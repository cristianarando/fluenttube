import json
import shutil
import sqlite3
import subprocess
from contextlib import closing
from pathlib import Path
from unittest.mock import patch

import pytest
from fastapi.testclient import TestClient
from sqlmodel import Session

from backend.app.config import BACKEND_DIR, settings
from backend.app.database import get_session
from backend.app.main import app
from backend.app.models import Job, LocalVideoMedia, Segment, Video
from backend.app.services import audio_service
from backend.app.services.british_service import tts_cache_dir
from backend.app.services.local_video import _mp4_needs_preparation
from backend.app.services.media_files import MediaFiles, media_root


@pytest.fixture
def storage_client(isolate_application_storage, monkeypatch, tmp_path):
    engine = isolate_application_storage
    monkeypatch.setattr(settings, "MODEL_CACHE_DIR", str(tmp_path / "models"))

    def override_get_session():
        with Session(engine) as session:
            yield session

    app.dependency_overrides[get_session] = override_get_session
    with TestClient(app) as client:
        yield client, engine, tmp_path
    app.dependency_overrides.clear()


def _make_fragmented_mp4(destination: Path) -> None:
    ffmpeg = shutil.which("ffmpeg")
    if not ffmpeg:
        pytest.skip("FFmpeg is required for storage compaction test")
    destination.parent.mkdir(parents=True, exist_ok=True)
    regular = destination.with_suffix(".seed.mp4")
    subprocess.run(
        [
            ffmpeg, "-v", "error", "-y",
            "-f", "lavfi", "-i", "color=c=navy:s=320x180:d=2",
            "-f", "lavfi", "-i", "sine=frequency=440:duration=2",
            "-c:v", "libx264", "-pix_fmt", "yuv420p", "-c:a", "aac", "-shortest",
            str(regular),
        ],
        check=True,
        capture_output=True,
        timeout=30,
    )
    subprocess.run(
        [
            ffmpeg, "-v", "error", "-y",
            "-i", str(regular), "-c", "copy",
            "-movflags", "frag_keyframe+empty_moov",
            str(destination),
        ],
        check=True,
        capture_output=True,
        timeout=30,
    )
    playback = MediaFiles(destination).playback
    subprocess.run(
        [
            ffmpeg, "-v", "error", "-y",
            "-i", str(destination), "-map", "0:v:0", "-map", "0:a:0?",
            "-c", "copy", "-movflags", "+faststart",
            str(playback),
        ],
        check=True,
        capture_output=True,
        timeout=30,
    )
    regular.unlink(missing_ok=True)


def test_storage_summary_and_safe_optimization(storage_client):
    client, engine, tmp_path = storage_client

    # 1. Seed owned fragmented local video + .playback.mp4 (without thumbnail)
    owned_rel = "local/owned.mp4"
    owned_source = media_root() / owned_rel
    _make_fragmented_mp4(owned_source)
    owned_playback = MediaFiles(owned_source).playback
    assert _mp4_needs_preparation(owned_source)
    assert owned_playback.is_file() and not _mp4_needs_preparation(owned_playback)

    # 2. Seed recoverable failed local_ingest source (must be protected!)
    recoverable_rel = "local/recoverable.mp4"
    recoverable_source = media_root() / recoverable_rel
    recoverable_source.write_bytes(b"keep-recoverable-source")

    # 3. Seed orphan file in media/local (must be removed!)
    orphan_file = media_root() / "local" / "orphan.pending.mp4"
    orphan_file.write_bytes(b"stale-orphan-bytes")

    # 4. Seed temp wav file
    audio_service.ensure_temp_dir()
    temp_file = audio_service.TEMP_DIR / "leftover.wav"
    temp_file.write_bytes(b"leftover-temp-wav")

    # 5. Seed TTS cache mp3
    tts_dir = tts_cache_dir()
    tts_dir.mkdir(parents=True, exist_ok=True)
    tts_file = tts_dir / "sample.mp3"
    tts_file.write_bytes(b"cached-tts-audio")

    # 6. Seed DB backup sibling file
    db_path = Path(engine.url.database).resolve()
    bak_file = db_path.with_name(db_path.name + ".pre-phonetics-testbak.bak")
    bak_file.write_bytes(b"old-backup-bytes")

    # 7. Seed cached model directory
    model_dir = tmp_path / "models" / f"models--Systran--faster-whisper-{settings.SPEECH_MODEL}"
    model_dir.mkdir(parents=True, exist_ok=True)
    (model_dir / "model.bin").write_bytes(b"m" * 128)

    with Session(engine) as session:
        video = Video(
            source_key="local:owned",
            title="Owned video",
            duration_seconds=2.0,
            transcription_source="local_asr",
        )
        session.add(video)
        session.flush()
        session.add(LocalVideoMedia(video_id=video.id, file_relative_path=owned_rel))
        session.add(
            Segment(
                video_id=video.id,
                position=0,
                start_seconds=0.0,
                end_seconds=2.0,
                text="Hello world.",
                timing_quality="word",
            )
        )
        session.add(
            Job(
                client_request_id="failed-import",
                request_hash="hash-failed",
                kind="local_ingest",
                status="failed",
                payload_json=json.dumps({"file_relative_path": recoverable_rel, "title": "Saved"}),
            )
        )
        session.commit()
        video_id = video.id

    # Inspect GET /api/storage
    summary = client.get("/api/storage")
    assert summary.status_code == 200
    data = summary.json()
    assert data["video_count"] == 1
    assert data["playback_copy_count"] == 1
    assert data["temp_file_count"] == 1
    assert data["orphan_media_count"] == 1
    assert data["tts_cache_count"] == 1
    assert data["db_backups_count"] == 1
    assert data["models_bytes"] == 128
    assert data["cached_models"][0]["active"] is True
    assert data["reclaimable_bytes"] == (
        data["playback_copies_bytes"]
        + data["temp_files_bytes"]
        + data["orphan_media_bytes"]
        + data["db_backups_bytes"]
    )

    # Default optimisation preserves backups, playback in use and TTS.
    original_bytes = owned_source.read_bytes()
    playback_bytes = owned_playback.read_bytes()
    opt = client.post("/api/storage/optimize", json={})
    assert opt.status_code == 200
    result = opt.json()
    assert result["compacted_videos"] == 0
    assert result["skipped_playback_copies"] == 1
    assert result["removed_temp_files"] == 1
    assert result["removed_orphan_files"] == 1
    assert result["removed_db_backups"] == 0
    assert result["removed_tts_files"] == 0
    assert result["generated_thumbnails"] == 1
    assert result["bytes_freed"] > 0

    # The fast-start derivative still streams without touching the original.
    assert owned_source.read_bytes() == original_bytes
    assert owned_playback.read_bytes() == playback_bytes
    assert _mp4_needs_preparation(owned_source)
    assert not _mp4_needs_preparation(owned_playback)
    assert MediaFiles(owned_source).thumbnail.is_file()
    with patch("backend.app.services.local_video.subprocess.run", side_effect=AssertionError("Must not remux")):
        stream = client.get(f"/api/videos/{video_id}/media", headers={"Range": "bytes=0-31"})
    assert stream.status_code == 206
    assert len(stream.content) == 32

    # Only explicitly selected backups can be removed.
    assert recoverable_source.is_file()
    assert not orphan_file.exists()
    assert not temp_file.exists()
    assert bak_file.read_bytes() == b"old-backup-bytes"
    assert tts_file.is_file()

    # DB integrity stays ok
    with closing(sqlite3.connect(db_path)) as conn:
        assert conn.execute("PRAGMA integrity_check").fetchone()[0] == "ok"

    # Now opt-in to clearing TTS cache
    opt_tts = client.post("/api/storage/optimize", json={"clean_tts_cache": True, "clean_db_backups": True})
    assert opt_tts.json()["removed_db_backups"] == 1
    assert not bak_file.exists()
    assert opt_tts.status_code == 200
    assert opt_tts.json()["removed_tts_files"] == 1
    assert not tts_file.exists()


def test_storage_optimize_returns_409_when_job_active(storage_client):
    client, engine, _ = storage_client
    with Session(engine) as session:
        session.add(
            Job(
                client_request_id="active-job",
                request_hash="hash-active",
                kind="local_ingest",
                status="running",
                payload_json=json.dumps({"file_relative_path": "local/active.mp4"}),
            )
        )
        session.commit()
    res = client.post("/api/storage/optimize", json={})
    assert res.status_code == 409
    assert res.json()["error"]["code"] == "STORAGE_BUSY"


def test_british_audio_error_uses_canonical_envelope(storage_client, monkeypatch):
    client, _, _ = storage_client
    from backend.app.routers import british

    async def boom(_text):
        raise RuntimeError("sensitive internal detail")

    monkeypatch.setattr(british, "get_or_create_british_audio", boom)
    res = client.get("/api/british/audio", params={"text": "hello"})
    assert res.status_code == 503
    body = res.json()
    assert body["error"]["code"] == "AUDIO_UNAVAILABLE"
    assert "sensitive internal detail" not in res.text


def test_check_environment_resolves_model_cache_against_backend_dir(monkeypatch, tmp_path):
    from backend import check_environment as env_mod

    monkeypatch.setattr(settings, "MODEL_CACHE_DIR", "./data/models")
    report = env_mod.check_environment()
    expected = (BACKEND_DIR / "data" / "models").resolve()
    assert Path(report["models"]["cache_dir"]) == expected


def test_cleanup_orphaned_temp_files_keeps_active_paths(isolate_application_storage):
    audio_service.ensure_temp_dir()
    stale = audio_service.TEMP_DIR / "stale.wav"
    active = audio_service.TEMP_DIR / "active.wav"
    stale.write_bytes(b"12345")
    active.write_bytes(b"67890")
    removed, freed = audio_service.cleanup_orphaned_temp_files({active})
    assert removed == 1
    assert freed == 5
    assert not stale.exists()
    assert active.exists()
