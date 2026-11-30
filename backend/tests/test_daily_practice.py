"""Cross-feature regressions using the same API and database as the app."""
import json
import sqlite3
from contextlib import closing
from zipfile import ZipFile

from fastapi.testclient import TestClient
from sqlalchemy import event
from sqlmodel import Session, select

from backend.app import database
from backend.app.main import app
from backend.app.models import DictationAttempt, Job, LocalVideoMedia, Segment, ShadowingAttempt, Video
from backend.app.services.local_video import media_root
from scripts.restore_backup import restore


def seed(key, count=1):
    with Session(database.engine) as db:
        video = Video(source_key=key, title=key, duration_seconds=count, transcription_source="local_asr")
        db.add(video)
        db.flush()
        rows = [Segment(video_id=video.id, position=n, start_seconds=n, end_seconds=n+1,
                        text="Open the window.", timing_quality="word") for n in range(count)]
        db.add_all(rows)
        db.flush()
        identifiers = video.id, rows[0].id
        db.commit()
        return identifiers


def completed_job(segment_id):
    with Session(database.engine) as db:
        job = Job(client_request_id=str(segment_id), request_hash="hash", kind="shadowing", status="succeeded",
                  payload_json=json.dumps({"segment_id": segment_id}),
                  result_json=json.dumps({"insertions": [{"text": "red"}], "timing_basis": "segment_window"}))
        db.add(job)
        db.flush()
        db.add(ShadowingAttempt(segment_id=segment_id, job_id=job.id, status="scored",
                                recognized_text="Open the red window.", model_name="fixture",
                                device="cpu", compute_type="int8", scoring_version="1"))
        job_id = job.id
        db.commit()
        return job_id


def test_resume_restore_hints_and_correct_reference():
    client = TestClient(app)
    video, segment = seed("lesson")
    base = f"/api/segments/{segment}"
    sessions = base + "/sessions"
    attempt = client.post(sessions, json={"resume": True}).json()
    path = "/api/sessions/" + attempt["id"]
    client.post(path+"/hint", json={"display_token_index": 0, "letter_count": 2}).raise_for_status()
    resumed = client.post(sessions, json={"resume": True}).json()
    assert resumed["id"] == attempt["id"] and resumed["hinted_prefixes"] == {"0": "Op"}
    checked = client.post(path+"/check", json={"input_text": "Open the window."}).json()
    assert checked["is_exact"] and checked["assisted"]
    assert client.post(sessions, json={"resume": True}).json()["last_result"]["assisted"]
    assert client.post(sessions, json={}).json()["hinted_display_indices"] == []
    completed_job(segment)
    assert client.get(f"/api/videos/{video}/mistakes").json()["segment_ids"] == [segment]
    history = client.get(base+"/shadowing-attempts").json()["items"][0]
    assert history["insertions"] == [{"text":"red"}] and history["timing_basis"] == "segment_window"
    response = client.patch(base+"/transcript", json={"previous_text": "Open the window.", "text": "Open the door."})
    response.raise_for_status()
    row = response.json()["segments"][0]
    assert row["text"] == "Open the door." and not row["completed"] and row["best_word_match_score"] is None
    assert client.get(path).json()["previous_reference_text"] == "Open the window."
    assert client.post(path+"/check", json={"input_text": row["text"]}).status_code == 409
    assert client.patch(base+"/transcript", json={"previous_text": "Open the window.", "text": "Stale edit."}).status_code == 409
    assert client.get(f"/api/videos/{video}/mistakes").json()["segment_ids"] == []
    prior = client.get(base+"/shadowing-attempts").json()["items"][0]
    assert prior["reference_text"] == "Open the window." and not prior["current_transcript"]
    with Session(database.engine) as db:
        earlier = db.exec(select(DictationAttempt)).one()
        assert earlier.input_text == "Open the window." and earlier.assisted


def test_deletion_removes_only_owned_jobs():
    client = TestClient(app)
    first, seg = seed("one")
    second, other = seed("two")
    deleted, kept = completed_job(seg), completed_job(other)
    client.delete(f"/api/videos/{first}").raise_for_status()
    assert client.get("/api/jobs/"+deleted).status_code == 404
    assert client.get("/api/jobs/"+kept).status_code == 200
    assert client.get(f"/api/segments/{other}/shadowing-attempts").json()["total"] == 1
    assert client.get(f"/api/videos/{second}").status_code == 200


def test_detail_query_count_independent_of_sentence_count():
    client = TestClient(app)
    short, _ = seed("short", 1)
    long_video, _ = seed("long", 60)
    counts = []
    for video in (short, long_video):
        queries = []
        def track(conn, cursor, statement, parameters, context, executemany):
            if statement.lstrip().upper().startswith("SELECT"):
                queries.append(statement)
        event.listen(database.engine, "before_cursor_execute", track)
        try:
            client.get(f"/api/videos/{video}").raise_for_status()
        finally:
            event.remove(database.engine, "before_cursor_execute", track)
        counts.append(len(queries))
    assert counts[0] == counts[1] <= 6


def test_recoverable_imports_include_failed_source_and_allow_discard():
    client = TestClient(app)
    folder = media_root() / "local"
    folder.mkdir(parents=True)
    path = folder / "interview.mp4"
    path.write_bytes(b"fixture")
    with Session(database.engine) as db:
        entry = Job(kind="local_ingest", status="failed", client_request_id="import", request_hash="h",
                    payload_json=json.dumps({"title":"Interview", "file_relative_path":"local/interview.mp4"}),
                    error_code="MODEL_UNAVAILABLE")
        db.add(entry)
        db.commit()
        job_id = entry.id
    saved = client.get("/api/jobs/recoverable/local").json()
    assert len(saved) == 1 and saved[0]["title"] == "Interview" and saved[0]["error"]["details"]["can_resume"]
    client.delete("/api/jobs/"+job_id).raise_for_status()
    assert not path.exists() and client.get("/api/jobs/recoverable/local").json() == []


def test_backup_restores_sqlite_media_and_browser_state(tmp_path):
    client = TestClient(app)
    video, segment = seed("backup")
    job_id = completed_job(segment)
    relative = "local/source.mp4"
    source = media_root()/relative
    source.parent.mkdir(parents=True)
    source.write_bytes(b"video fixture")
    with Session(database.engine) as db:
        db.add(LocalVideoMedia(video_id=video, file_relative_path=relative))
        db.commit()
    draft = json.dumps({"state":{"drafts":{str(segment):"Open the"}}})
    backup = client.post("/api/backup", json={"drafts":draft,"preferences":None})
    backup.raise_for_status()
    archive = tmp_path/"snapshot.zip"
    archive.write_bytes(backup.content)
    with ZipFile(archive) as contents:
        assert json.loads(contents.read("browser.json"))["drafts"] == draft
    restored = tmp_path/"restored"
    restore(archive, restored)
    assert (restored/"media"/relative).read_bytes() == b"video fixture"
    with closing(sqlite3.connect(restored/"library.db")) as db:
        assert db.execute("SELECT recognized_text FROM shadowingattempt WHERE job_id=?",(job_id,)).fetchone()[0] == "Open the red window."


def test_bundled_course_demonstrations_and_pilot_can_play_offline():
    client = TestClient(app)
    units = client.get("/api/phonetics/course").json()
    assert len(units) == 60 and all(unit["takes"] for unit in units)
    for word in ("ship", "sheep", "fan", "van", "thin", "sin", "happy"):
        audio = client.get("/api/phonetics/examples/"+word)
        assert audio.headers["content-type"] == "audio/mpeg" and len(audio.content) > 1000
    for unit in units:
        recordings = [client.get(f"/api/phonetics/course/{unit['id']}/takes/{i}").content for i in range(len(unit["takes"]))]
        assert all(len(clip) > 1000 for clip in recordings)
        if unit["id"] in {"C45","D53","D58"}:
            assert len(set(recordings)) == 2

def test_ollama_health_tracks_actual_requests_without_a_gemini_key(monkeypatch):
    import asyncio
    from unittest.mock import AsyncMock
    from backend.app.config import settings
    from backend.app.services.llm_tutor import tutor_service
    monkeypatch.setattr(settings, "TUTOR_ENABLED", True)
    monkeypatch.setattr(settings, "TUTOR_PROVIDER", "ollama")
    monkeypatch.setattr(settings, "GEMINI_API_KEY", None)
    monkeypatch.setattr(tutor_service, "_last_availability", {}, raising=False)
    assert tutor_service.health() == {"enabled":True, "provider":"ollama", "state":"configured"}
    generate = AsyncMock(return_value="The explanation")
    monkeypatch.setattr(tutor_service, "_generate_text", generate)
    asyncio.run(tutor_service._safe_generate_text(None, "text", "instruction", 1))
    assert tutor_service.health()["state"] == "available"
    generate.side_effect = TimeoutError()
    import pytest
    with pytest.raises(TimeoutError):
        asyncio.run(tutor_service._safe_generate_text(None, "text", "instruction", 1))
    assert tutor_service.health()["state"] == "temporarily unavailable"
