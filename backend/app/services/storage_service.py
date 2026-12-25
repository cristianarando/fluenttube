"""Local storage inspector and safe, lossless space optimizer."""

from contextlib import closing
import json
import logging
from pathlib import Path
import sqlite3
import stat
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
        p for p in db_path.parent.glob(f"{db_path.name}.pre-phonetics-*.bak") if p.is_file() and not p.is_symlink()
    )


FileIdentity = tuple[int, int, int, int, int]


def _identity(path: Path) -> FileIdentity | None:
    """Skip links, non-regular files, hard links and unidentifiable entries."""
    try:
        info = path.lstat()
        if stat.S_ISREG(info.st_mode) and info.st_nlink == 1 and info.st_ino:
            return info.st_dev, info.st_ino, info.st_size, info.st_mtime_ns, info.st_ctime_ns
    except OSError:
        pass
    return None


def _list_local_candidates(local_dir: Path) -> dict[Path, FileIdentity]:
    return _inventory(local_dir)


def _inventory(local_dir: Path) -> dict[Path, FileIdentity]:
    # The app only publishes direct children. Never descend into junctions.
    if not local_dir.is_dir() or local_dir.is_symlink() or local_dir.resolve() != local_dir:
        return {}
    return {p: identity for p in local_dir.iterdir() if (identity := _identity(p))}


def _owned_media_sets(session: Session) -> tuple[list[tuple[Path, float | None]], set[Path] | None]:
    root = media_root()
    videos = []
    protected: set[Path] = set()
    ambiguous = False

    def protect(relative):
        nonlocal ambiguous
        if (not isinstance(relative, str) or "\\x00" in relative or Path(relative).is_absolute()
                or (root / relative).parent != root / "local"):
            ambiguous = True
            return None
        source = root / relative
        paths = MediaFiles(source).owned()
        if protected.intersection(paths) or source.is_symlink():
            ambiguous = True
        protected.update(paths)
        return source

    rows = session.exec(
        select(LocalVideoMedia.file_relative_path, Video.duration_seconds).outerjoin(
            Video, Video.id == LocalVideoMedia.video_id
        )
    ).all()
    for relative, duration in rows:
        if source := protect(relative):
            videos.append((source, duration))

    for payload in session.exec(select(Job.payload_json).where(
        Job.kind == "local_ingest", Job.status.in_(["queued", "running", "failed"])
    )):
        try:
            protect(json.loads(payload).get("file_relative_path"))
        except (ValueError, TypeError, AttributeError):
            ambiguous = True
    # A corrupt manifest is not permission to reclaim unrecognised bytes.
    return videos, None if ambiguous else protected


def _remove_redundant_copy(source: Path) -> tuple[int, str | None]:
    """Never replace a source. Only discard an unused, byte-identical copy.

    Byte equality includes timed metadata, subtitles, chapters, all tracks and
    attachments. A prepared MP4 may be in a pending FileResponse, even if no
    handle is open yet. Keep it whenever the player can select it.
    """
    playback = MediaFiles(source).playback
    with _playback_lock:
        try:
            original, duplicate = _identity(source), _identity(playback)
            if not original or not duplicate or source.parent.resolve() != media_root() / "local":
                return 0, "A file is missing, linked or inaccessible."
            if source.suffix.lower() != ".mp4" or _mp4_needs_preparation(source):
                return 0, "The player may still need the prepared copy."
            if not duplicate[2] or duplicate[2] != original[2]:
                return 0, "The files differ in size."
            audio_service.probe_audio(source)
            with source.open("rb") as a, playback.open("rb") as b:
                while block := a.read(1024 * 1024):
                    if block != b.read(len(block)):
                        return 0, "The files differ in content."
            if _identity(source) != original or _identity(playback) != duplicate:
                return 0, "A file changed during inspection."
            playback.unlink()
            return duplicate[2], None
        except (AppException, OSError):
            return 0, "A file is in use or could not be verified."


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
    if protected_paths is not None:
        for entry, identity in _inventory(local_dir).items():
            if entry not in protected_paths:
                orphan_media_bytes += identity[2]
                orphan_media_count += 1

    temp_files_bytes = 0
    temp_file_count = 0
    temp_dir = audio_service.TEMP_DIR
    if temp_dir.is_dir() and audio_service.temp_directory_is_separate():
        for entry in temp_dir.iterdir():
            try:
                if entry.suffix.lower() in {".raw", ".wav"} and (identity := _identity(entry)):
                    temp_files_bytes += identity[2]
                    temp_file_count += 1
            except OSError:
                continue

    tts_cache_bytes = 0
    tts_cache_count = 0
    tts_dir = tts_cache_dir()
    if tts_dir.is_dir() and tts_dir.resolve() == tts_dir:
        for entry in tts_dir.iterdir():
            try:
                if not entry.is_symlink() and entry.is_file() and entry.suffix.lower() == ".mp3":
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
    local_dir = media_root() / "local"
    candidates = _list_local_candidates(local_dir) if options.clean_orphan_media else {}
    db_path = _db_file_path(session)
    bytes_freed = compacted_videos = removed_temp_files = removed_orphan_files = 0
    removed_db_backups = removed_tts_files = generated_thumbnails = 0

    session.execute(text("BEGIN IMMEDIATE"))
    try:
        if session.exec(select(Job.id).where(Job.status.in_(["queued", "running"])).limit(1)).first():
            raise AppException(
                code="STORAGE_BUSY", status_code=409, retryable=True,
                message="Wait for imports and speaking evaluations to finish, then try again.",
            )
        owned_videos, protected_paths = _owned_media_sets(session)
        if protected_paths is not None and local_dir.resolve() == local_dir:
            for entry, identity in candidates.items():
                if entry in protected_paths or entry.parent != local_dir or _identity(entry) != identity:
                    continue
                try:
                    entry.unlink()
                except OSError:
                    continue
                removed_orphan_files += 1
                bytes_freed += identity[2]
    finally:
        session.rollback()

    skip_reasons: set[str] = set()
    skipped_playback_copies = 0
    if protected_paths is None:
        skip_reasons.add("Some owners could not be verified. Media cleanup was skipped.")
    if options.compact_playback_copies:
        for source, _ in owned_videos:
            if not MediaFiles(source).playback.is_file():
                continue
            if protected_paths is None:
                skipped_playback_copies += 1
                continue
            freed, reason = _remove_redundant_copy(source)
            if reason:
                skipped_playback_copies += 1
                skip_reasons.add(reason)
            else:
                bytes_freed += freed
                compacted_videos += 1

    if options.backfill_thumbnails and protected_paths is not None:
        for source, duration in owned_videos:
            if _identity(source) and source.parent.resolve() == local_dir and duration and duration > 0 and not MediaFiles(source).thumbnail.is_file():
                create_thumbnail(source, duration)
                if MediaFiles(source).thumbnail.is_file():
                    generated_thumbnails += 1
                    bytes_freed -= _file_size(MediaFiles(source).thumbnail)

    if options.clean_temp_files:
        removed_temp_files, freed_temp = audio_service.cleanup_orphaned_temp_files()
        bytes_freed += freed_temp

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
                            bak.unlink()
                            removed_db_backups += 1
                            bytes_freed += size
                        except OSError as exc:
                            logger.warning("Could not remove DB backup %s: %s", bak, exc)
            except sqlite3.Error as exc:
                logger.warning("Skipping DB backup cleanup due to integrity check error: %s", exc)

    if options.clean_tts_cache:
        tts_dir = tts_cache_dir()
        if tts_dir.is_dir() and tts_dir.resolve() == tts_dir:
            for entry in list(tts_dir.iterdir()):
                try:
                    if not entry.is_symlink() and entry.is_file() and entry.suffix.lower() == ".mp3":
                        size = entry.stat().st_size
                        entry.unlink()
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
        bytes_freed=max(0, bytes_freed),
        skipped_playback_copies=skipped_playback_copies,
        skip_reasons=sorted(skip_reasons),
        compacted_videos=compacted_videos,
        removed_temp_files=removed_temp_files,
        removed_orphan_files=removed_orphan_files,
        removed_db_backups=removed_db_backups,
        removed_tts_files=removed_tts_files,
        generated_thumbnails=generated_thumbnails,
        summary=get_storage_summary(session),
    )
