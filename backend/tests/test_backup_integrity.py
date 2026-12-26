"""Archive and restore contracts. All libraries and browser data are disposable."""
from contextlib import closing
import json
import os
from pathlib import Path
import sqlite3
import subprocess
import sys
from zipfile import BadZipFile, ZipFile

import pytest
from fastapi.testclient import TestClient
from sqlmodel import Session, select

from backend.app import database
from backend.app.config import settings
from backend.app.main import app
from backend.app.models import Job, LocalVideoMedia, Video
from backend.app.services.media_files import MediaFiles, media_root
from scripts.restore_backup import restore

DRAFT = json.dumps({"state": {"drafts": {"1": "We could"}, "retryingSegmentId": None,
                              "resumeView": {"source": "local:test", "segmentId": 1, "step": "dictate"}},
                    "version": 0})
PREFS = json.dumps({"playbackSpeed": 1.25, "autoAdvance": True, "autoLoop": False, "explanationLanguage": "en"})
SECRET = "redaction-check-value"


@pytest.fixture
def library(tmp_path, db_session, monkeypatch):
    assert media_root().is_relative_to(tmp_path)
    assert Path(database.engine.url.database).is_relative_to(tmp_path)
    monkeypatch.setattr(settings, "MODEL_CACHE_DIR", str(tmp_path / "models"))
    monkeypatch.setattr(settings, "GEMINI_API_KEY", SECRET)
    source = media_root() / "local" / "test.mp4"
    source.parent.mkdir(parents=True)
    video = Video(source_key="local:test", title="Test", duration_seconds=2.0, transcription_source="local_asr")
    db_session.add(video)
    db_session.flush()
    db_session.add(LocalVideoMedia(video_id=video.id, file_relative_path="local/test.mp4"))
    db_session.add(Job(kind="local_ingest", client_request_id="failed", request_hash="fixture", status="failed",
                       payload_json=json.dumps({"file_relative_path": "local/pending.webm"})))
    db_session.add(Job(kind="shadowing", client_request_id="spoken", request_hash="fixture", status="succeeded",
                       payload_json=json.dumps({"wav_path": str(tmp_path / "voice.wav"), "segment_id": 1})))
    db_session.commit()
    return source


def download(tmp_path):
    response = TestClient(app).post("/api/backup", json={"drafts": DRAFT, "preferences": PREFS})
    assert response.status_code == 200, response.text[:150]
    archive = tmp_path / "backup.zip"
    archive.write_bytes(response.content)
    return archive


@pytest.mark.parametrize("revision", ["0003_transcript", "0004_practice", "0005_cards"])
def test_backup_restores_complete_profile_without_recordings_or_keys(tmp_path, library, revision):
    for path in MediaFiles(library).owned():
        path.write_bytes(path.name.encode())
    for extra in ("local/orphan.mp4", ".upload-staging/input.raw", "tts_uk/example.mp3", ".env"):
        path = media_root() / extra
        path.parent.mkdir(exist_ok=True)
        path.write_bytes(SECRET.encode())
    (tmp_path / "voice.wav").write_bytes(SECRET.encode())
    if revision != "0005_cards":
        with database.engine.begin() as db:
            db.exec_driver_sql("DROP TABLE expression_card")
            db.exec_driver_sql("UPDATE alembic_version SET version_num='0004_practice'")
    if revision == "0003_transcript":
        with database.engine.begin() as db:
            db.exec_driver_sql("DROP TABLE review_evidence")
            db.exec_driver_sql("DROP TABLE review_item")
            db.exec_driver_sql("UPDATE alembic_version SET version_num='0003_transcript'")
    archive = download(tmp_path)
    with ZipFile(archive) as data:
        assert set(data.namelist()) == {
            "library.db", "media/local/test.mp4", "media/local/test.transcript.json", "media/local/test.thumb.jpg",
            "format.txt", "browser.json", "media-report.json",
        }
        assert json.loads(data.read("media-report.json")) == {"missing_sources": ["local/pending.webm"]}
        assert json.loads(data.read("browser.json")) == {
            "format": "fluenttube-browser-1", "drafts": DRAFT, "preferences": PREFS,
        }
        for name in data.namelist():
            assert SECRET.encode() not in data.read(name)
        assert b"voice.wav" not in data.read("library.db")
    restored = tmp_path / "new"
    restore(archive, restored)
    assert (restored / "media/local/test.mp4").read_bytes() == library.read_bytes()
    fresh = database.get_engine("sqlite:///" + (restored / "library.db").as_posix())
    try:
        database.init_db(fresh)
        database.init_db(fresh)
        with fresh.connect() as db:
            assert db.exec_driver_sql("PRAGMA integrity_check").scalar() == "ok"
            assert db.exec_driver_sql("SELECT version_num FROM alembic_version").scalar() == "0005_cards"
            assert db.exec_driver_sql("SELECT count(*) FROM job").scalar() == 2
    finally:
        fresh.dispose()
    with Session(database.engine) as db:
        assert "voice.wav" in db.exec(select(Job.payload_json).where(Job.client_request_id == "spoken")).one()
    with pytest.raises(ValueError, match="new destination"):
        restore(archive, restored)


def test_backup_busy_and_sensitive_progress(library, db_session):
    client = TestClient(app)
    for key, value in (("preferences", json.dumps({"apiKey": SECRET})), ("drafts", DRAFT.replace("We could", SECRET))):
        response = client.post("/api/backup", json={key: value})
        assert response.status_code == 422 and SECRET not in response.text
    db_session.add(Job(kind="shadowing", client_request_id="busy", request_hash="fixture", status="running"))
    db_session.commit()
    response = client.post("/api/backup", json={})
    assert response.status_code == 409 and response.json()["error"]["code"] == "BACKUP_BUSY"


def test_restore_command_rejects_damaged_zip_then_accepts_fresh_destination(tmp_path, library):
    library.write_bytes(b"known-source-bytes")
    archive = download(tmp_path)
    damaged = tmp_path / "corrupt.zip"
    damaged.write_bytes(archive.read_bytes().replace(b"known-source-bytes", b"known-source-bYtes", 1))
    target = tmp_path / "fresh profile"
    script = Path(__file__).resolve().parents[2] / "scripts" / "restore_backup.py"
    for source, expected in [(damaged, 2), (archive, 0), (archive, 2)]:
        result = subprocess.run([sys.executable, "-I", str(script), str(source), str(target)],
                                capture_output=True, timeout=15, cwd=tmp_path)
        assert result.returncode == expected, result.stderr
        if source == damaged:
            assert not target.exists()
    assert (target / "media/local/test.mp4").read_bytes() == library.read_bytes()


@pytest.mark.parametrize("link", ["directory", "hard", "symbolic"])
def test_backup_refuses_redirected_sources_and_sidecars(tmp_path, library, link, monkeypatch):
    private = tmp_path / "private"
    private.mkdir()
    outside = private / library.name
    outside.write_text(SECRET)
    if link == "directory":
        library.parent.rmdir()
        if os.name == "nt":
            import _winapi
            _winapi.CreateJunction(str(private), str(library.parent))
        else:
            library.parent.symlink_to(private, target_is_directory=True)
    elif link == "hard":
        MediaFiles(library).thumbnail.hardlink_to(outside)
    else:
        derivative = MediaFiles(library).checkpoint
        try:
            derivative.symlink_to(outside)
        except OSError as error:
            if getattr(error, "winerror", None) != 1314:
                raise
            # Windows without developer mode may prohibit symlink creation.
            derivative.write_text(SECRET)
            original = Path.resolve
            monkeypatch.setattr(Path, "resolve", lambda p, *a, **kw: outside if p == derivative else original(p, *a, **kw))
    response = TestClient(app).post("/api/backup", json={})
    assert response.status_code == 409 and response.json()["error"]["code"] == "BACKUP_MEDIA_PATH"
    assert outside.read_text() == SECRET


def test_secret_in_old_job_diagnostic_is_not_downloaded(library, db_session):
    db_session.add(Job(kind="shadowing", client_request_id="sensitive", request_hash="fixture",
                       status="failed", error_message="Configuration error " + SECRET))
    db_session.commit()
    response = TestClient(app).post("/api/backup", json={})
    assert response.status_code == 409 and response.json()["error"]["code"] == "BACKUP_SENSITIVE"
    assert SECRET not in response.text


@pytest.mark.parametrize("issue", [
    "future", "invalid_db", "fk", "bad_browser", "unknown_file", "wrong_format", "missing_media",
    "bad_zip", "escape", "collision", "invalid_job", "future_draft",
])
def test_invalid_archive_never_publishes_partial_profile_and_retry_works(tmp_path, library, issue):
    library.write_bytes(b"media")
    good = download(tmp_path)
    with ZipFile(good) as data:
        files = {name: data.read(name) for name in data.namelist()}
    if issue in {"future", "fk", "invalid_job"}:
        path = tmp_path / "edited.db"
        path.write_bytes(files["library.db"])
        with closing(sqlite3.connect(path)) as db:
            db.execute("PRAGMA foreign_keys=OFF")
            db.execute({
                "future": "UPDATE alembic_version SET version_num='9999_future'",
                "fk": "UPDATE local_video_media SET video_id=9999",
                "invalid_job": "UPDATE job SET payload_json='{}' WHERE kind='local_ingest'",
            }[issue])
            db.commit()
        files["library.db"] = path.read_bytes()
    elif issue == "invalid_db":
        files["library.db"] = b"not a database"
    elif issue == "bad_browser":
        files["browser.json"] = b'{"format":"fluenttube-browser-1","preferences":"bad","drafts":null}'
    elif issue == "future_draft":
        progress = json.loads(files["browser.json"])
        progress["drafts"] = DRAFT.replace('"version": 0', '"version": 1')
        files["browser.json"] = json.dumps(progress).encode()
    elif issue == "unknown_file":
        files["media/.upload-staging/secret.raw"] = b"unexpected"
    elif issue == "escape":
        files["media/../../escape"] = b"escape"
    elif issue == "collision":
        files["media/local/TEST.mp4"] = b"collision"
    elif issue == "wrong_format":
        files["format.txt"] = b"unsupported"
    elif issue == "missing_media":
        del files["media/local/test.mp4"]
    bad = tmp_path / "invalid.zip"
    with ZipFile(bad, "w") as data:
        for name, contents in files.items():
            data.writestr(name, contents)
    if issue == "bad_zip":
        bad.write_bytes(bad.read_bytes()[:-50])
    destination = tmp_path / "fresh"
    with pytest.raises((ValueError, BadZipFile, sqlite3.DatabaseError)):
        restore(bad, destination)
    assert not destination.exists() and not (tmp_path / "escape").exists()
    assert library.read_bytes() == b"media"
    restore(good, destination)
    assert (destination / "media/local/test.mp4").read_bytes() == b"media"
