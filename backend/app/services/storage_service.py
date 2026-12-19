"""Local storage inspector and safe, lossless space optimizer."""

from contextlib import closing
import json
import logging
from pathlib import Path
import sqlite3
from sqlalchemy import text
from sqlmodel import Session, select

from backend.app.config import BACKEND_DIR, settings
from backend.app.errors import AppException
from backend.app.models import Job, LocalVideoMedia, Video
from backend.app.schemas import (
    CachedModelDTO,
    StorageOptimizeRequestDTO,
    StorageOptimizeResponseDTO,
    StorageSummaryDTO,
)
from backend.app.services import audio_service
from backend.app.services.british_service import tts_cache_dir
from backend.app.services.local_video import (
    _mp4_needs_preparation,
    _playback_lock,
    create_thumbnail,
)
from backend.app.services.media_files import MediaFiles, media_root

logger = logging.getLogger(__name__)


def _model_cache_dir() -> Path:
    raw = Path(settings.MODEL_CACHE_DIR)
    return (raw if raw.is_absolute() else BACKEND_DIR / raw).resolve()


def _dir_size(path: Path) -> int:
    total = 0
    if not path.exists():
        return 0
    for item in path.rglob("*"):
        try:
            if item.is_file():
                total += item.stat().st_size
        except OSError:
            continue
    return total


def _file_size(path: Path) -> int:
    try:
        return path.stat().st_size if path.is_file() else 0
    except OSError:
        return 0


def _db_file_path(session: Session) -> Path | None:
    database = session.get_bind().url.database
    if not database or database == ":memory:":
        return None
    path = Path(database).resolve()
    return path if path.exists() else None


def _db_total_bytes(db_path: Path | None) -> int:
    if not db_path:
        return 0
    return sum(
        _file_size(p)
        for p in (
            db_path,
            db_path.with_name(db_path.name + "-wal"),
            db_path.with_name(db_path.name + "-shm"),
        )
    )


def _db_backups(db_path: Path | None) -> list[Path]:
    if not db_path or not db_path.parent.exists():
        return []
    return sorted(
        p for p in db_path.parent.glob(f"{db_path.name}.pre-phonetics-*.bak") if p.is_file()
    )


def _owned_media_sets(session: Session) -> tuple[list[tuple[Path, float | None]], set[Path]]:
    root = media_root()
    owned_videos: list[tuple[Path, float | None]] = []
    protected_paths: set[Path] = set()

    rows = session.exec(
        select(LocalVideoMedia, Video.duration_seconds).join(
            Video, Video.id == LocalVideoMedia.video_id
        )
    ).all()
    for media, duration in rows:
        source = (root / media.file_relative_path).resolve()
        if not source.is_relative_to(root):
            continue
        owned_videos.append((source, duration))
        for candidate in MediaFiles(source).owned():
            protected_paths.add(candidate.resolve())

    job_payloads = session.exec(
        select(Job.payload_json).where(
            Job.kind == "local_ingest",
            Job.status.in_(["queued", "running", "failed"]),
        )
    ).all()
    for raw_payload in job_payloads:
        try:
            relative = json.loads(raw_payload).get("file_relative_path")
        except (ValueError, TypeError, AttributeError):
            continue
        if not relative:
            continue
        source = (root / relative).resolve()
        if not source.is_relative_to(root):
            continue
        for candidate in MediaFiles(source).owned():
            protected_paths.add(candidate.resolve())

    return owned_videos, protected_paths


def _stream_signature(probe: dict) -> list[tuple[str | None, str | None]]:
    return [
        (s.get("codec_type"), s.get("codec_name"))
        for s in probe.get("streams", [])
        if s.get("codec_type") in ("video", "audio")
    ]


def _probe_duration(probe: dict) -> float | None:
    try:
        value = float(probe.get("format", {}).get("duration"))
    except (TypeError, ValueError):
        return None
    return value


def get_storage_summary(session: Session) -> StorageSummaryDTO:
    root = media_root()
    owned_videos, protected_paths = _owned_media_sets(session)

    videos_bytes = 0
    video_count = 0
    playback_copies_bytes = 0
    playback_copy_count = 0

    seen_owned_sources: set[Path] = set()
    for source, _ in owned_videos:
        if source in seen_owned_sources:
            continue
        seen_owned_sources.add(source)
        files = MediaFiles(source)
        if source.is_file():
            videos_bytes += _file_size(source)
            video_count += 1
        videos_bytes += _file_size(files.thumbnail)
        if files.playback.is_file():
            playback_copies_bytes += _file_size(files.playback)
            playback_copy_count += 1

    orphan_media_bytes = 0
    orphan_media_count = 0
    local_dir = root / "local"
    if local_dir.exists():
        for entry in local_dir.rglob("*"):
            try:
                if entry.is_file() and entry.resolve() not in protected_paths:
                    orphan_media_bytes += entry.stat().st_size
                    orphan_media_count += 1
            except OSError:
                continue

    temp_files_bytes = 0
    temp_file_count = 0
    temp_dir = audio_service.TEMP_DIR
    if temp_dir.exists():
        for entry in temp_dir.iterdir():
            try:
                if entry.is_file():
                    temp_files_bytes += entry.stat().st_size
                    temp_file_count += 1
            except OSError:
                continue

    tts_cache_bytes = 0
    tts_cache_count = 0
    tts_dir = tts_cache_dir()
    if tts_dir.exists():
        for entry in tts_dir.iterdir():
            try:
                if entry.is_file() and entry.suffix.lower() == ".mp3":
                    tts_cache_bytes += entry.stat().st_size
                    tts_cache_count += 1
            except OSError:
                continue

    db_path = _db_file_path(session)
    database_bytes = _db_total_bytes(db_path)
    backups = _db_backups(db_path)
    db_backups_bytes = sum(_file_size(p) for p in backups)
    db_backups_count = len(backups)

    active_suffixes = {
        f"faster-whisper-{settings.SPEECH_MODEL}",
        f"faster-whisper-{settings.SPEECH_CPU_MODEL}",
    }
    cached_models: list[CachedModelDTO] = []
    models_bytes = 0
    model_dir = _model_cache_dir()
    if model_dir.exists():
        for entry in sorted(model_dir.iterdir(), key=lambda p: p.name):
            try:
                if entry.is_dir() and entry.name.startswith("models--"):
                    size = _dir_size(entry)
                    name = entry.name.replace("models--", "").replace("--", "/")
                    active = any(name.endswith("/" + suffix) or name == suffix for suffix in active_suffixes)
                    cached_models.append(CachedModelDTO(name=name, bytes=size, active=active))
                    models_bytes += size
                elif entry.is_file() and entry.name != "CACHEDIR.TAG":
                    models_bytes += entry.stat().st_size
            except OSError:
                continue

    total_bytes = (
        videos_bytes
        + playback_copies_bytes
        + temp_files_bytes
        + orphan_media_bytes
        + tts_cache_bytes
        + database_bytes
        + db_backups_bytes
        + models_bytes
    )
    reclaimable_bytes = (
        playback_copies_bytes
        + temp_files_bytes
        + orphan_media_bytes
        + db_backups_bytes
    )

    return StorageSummaryDTO(
        videos_bytes=videos_bytes,
        video_count=video_count,
        playback_copies_bytes=playback_copies_bytes,
        playback_copy_count=playback_copy_count,
        temp_files_bytes=temp_files_bytes,
        temp_file_count=temp_file_count,
        orphan_media_bytes=orphan_media_bytes,
        orphan_media_count=orphan_media_count,
        tts_cache_bytes=tts_cache_bytes,
        tts_cache_count=tts_cache_count,
        database_bytes=database_bytes,
        db_backups_bytes=db_backups_bytes,
        db_backups_count=db_backups_count,
        models_bytes=models_bytes,
        cached_models=cached_models,
        total_bytes=total_bytes,
        reclaimable_bytes=reclaimable_bytes,
    )


def optimize_storage(session: Session, options: StorageOptimizeRequestDTO) -> StorageOptimizeResponseDTO:
    session.execute(text("BEGIN IMMEDIATE"))
    busy = session.exec(
        select(Job.id).where(Job.status.in_(["queued", "running"]))
    ).first()
    if busy:
        session.rollback()
        raise AppException(
            code="STORAGE_BUSY",
            message="Wait for active imports or speaking evaluations to finish before optimizing storage.",
            status_code=409,
            retryable=True,
        )

    root = media_root()
    owned_videos, protected_paths = _owned_media_sets(session)
    db_path = _db_file_path(session)
    # Release SQLite write lock before running file checks, FFmpeg, or VACUUM.
    session.rollback()

    bytes_freed = 0
    compacted_videos = 0
    removed_temp_files = 0
    removed_orphan_files = 0
    removed_db_backups = 0
    removed_tts_files = 0
    generated_thumbnails = 0

    if options.compact_playback_copies:
        for source, _ in owned_videos:
            if source.suffix.lower() != ".mp4":
                continue
            playback = MediaFiles(source).playback
            if not source.is_file() or not playback.is_file() or _file_size(playback) <= 0:
                continue
            with _playback_lock:
                try:
                    if not playback.is_file() or _mp4_needs_preparation(playback):
                        continue
                    before_probe = audio_service.probe_audio(source)
                    after_probe = audio_service.probe_audio(playback)
                    before_sig = _stream_signature(before_probe)
                    after_sig = _stream_signature(after_probe)
                    before_dur = _probe_duration(before_probe)
                    after_dur = _probe_duration(after_probe)
                    if (
                        before_sig != after_sig
                        or before_dur is None
                        or after_dur is None
                        or abs(before_dur - after_dur) >= 0.5
                    ):
                        logger.warning(
                            "Skipping playback compaction for %s: stream or duration mismatch",
                            source.name,
                        )
                        continue
                    source_size = source.stat().st_size
                    playback.replace(source)
                    bytes_freed += max(0, source_size)
                    compacted_videos += 1
                except (AppException, OSError) as exc:
                    logger.warning("Could not compact playback copy for %s: %s", source.name, exc)

    if options.backfill_thumbnails:
        for source, duration in owned_videos:
            if source.is_file() and duration and duration > 0 and not MediaFiles(source).thumbnail.is_file():
                create_thumbnail(source, duration)
                if MediaFiles(source).thumbnail.is_file():
                    generated_thumbnails += 1

    if options.clean_temp_files:
        removed_temp_files, freed_temp = audio_service.cleanup_orphaned_temp_files()
        bytes_freed += freed_temp

    if options.clean_orphan_media:
        local_dir = root / "local"
        if local_dir.exists():
            for entry in list(local_dir.rglob("*")):
                try:
                    if entry.is_file() and entry.resolve() not in protected_paths:
                        size = entry.stat().st_size
                        entry.unlink(missing_ok=True)
                        removed_orphan_files += 1
                        bytes_freed += size
                except OSError as exc:
                    logger.warning("Could not remove orphan media file %s: %s", entry, exc)

    if options.clean_db_backups and db_path:
        backups = _db_backups(db_path)
        if backups:
            try:
                with closing(sqlite3.connect(db_path.as_uri() + "?mode=ro", uri=True)) as check_db:
                    integrity = check_db.execute("PRAGMA integrity_check").fetchone()[0]
                if integrity == "ok":
                    for bak in backups:
                        try:
                            size = bak.stat().st_size
                            bak.unlink(missing_ok=True)
                            removed_db_backups += 1
                            bytes_freed += size
                        except OSError as exc:
                            logger.warning("Could not remove DB backup %s: %s", bak, exc)
            except sqlite3.Error as exc:
                logger.warning("Skipping DB backup cleanup due to integrity check error: %s", exc)

    if options.clean_tts_cache:
        tts_dir = tts_cache_dir()
        if tts_dir.exists():
            for entry in list(tts_dir.iterdir()):
                try:
                    if entry.is_file() and entry.suffix.lower() == ".mp3":
                        size = entry.stat().st_size
                        entry.unlink(missing_ok=True)
                        removed_tts_files += 1
                        bytes_freed += size
                except OSError as exc:
                    logger.warning("Could not remove TTS cache file %s: %s", entry, exc)

    if options.vacuum_database and db_path:
        before_db = _db_total_bytes(db_path)
        try:
            with closing(sqlite3.connect(str(db_path), isolation_level=None)) as conn:
                conn.execute("PRAGMA wal_checkpoint(TRUNCATE)")
                conn.execute("VACUUM")
                conn.execute("PRAGMA wal_checkpoint(TRUNCATE)")
            after_db = _db_total_bytes(db_path)
            if before_db > after_db:
                bytes_freed += before_db - after_db
        except sqlite3.Error as exc:
            logger.warning("Database vacuum skipped: %s", exc)

    return StorageOptimizeResponseDTO(
        bytes_freed=bytes_freed,
        compacted_videos=compacted_videos,
        removed_temp_files=removed_temp_files,
        removed_orphan_files=removed_orphan_files,
        removed_db_backups=removed_db_backups,
        removed_tts_files=removed_tts_files,
        generated_thumbnails=generated_thumbnails,
        summary=get_storage_summary(session),
    )
