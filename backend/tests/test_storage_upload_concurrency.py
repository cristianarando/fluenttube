"""Storage and upload regression tests.

Uses the project's migrated, file-backed SQLite fixture. Calls the real route
function and service without starting the background worker. No sleeps, ASR,
FFmpeg, HTTP server, external network or user media are needed.
"""
import asyncio
import json
import queue
import sqlite3
from concurrent.futures import ThreadPoolExecutor
from contextlib import closing
from io import BytesIO
from pathlib import Path
from threading import Event

import pytest
from fastapi import UploadFile
from sqlmodel import Session, select

from backend.app.config import settings
from backend.app.errors import AppException
from backend.app.models import Job
from backend.app.routers.local_videos import upload_local_video
from backend.app.schemas import StorageOptimizeRequestDTO
from backend.app.services import audio_service, local_video, storage_service
from backend.app.services.jobs import job_runner
from backend.app.services.media_files import MediaFiles, media_root


DATA = b"isolated bytes for the storage protocol"
PROBE = {
    "streams": [{"codec_type": "video", "codec_name": "h264"}],
    "format": {"duration": "2.0"},
}
TIMEOUT = 15


@pytest.fixture
def engine(isolate_application_storage, monkeypatch, tmp_path):
    monkeypatch.setattr(settings, "MODEL_CACHE_DIR", str(tmp_path / "models"))
    monkeypatch.setattr(job_runner, "queue", queue.Queue(maxsize=1))
    monkeypatch.setattr(job_runner, "_pending", set())
    monkeypatch.setattr(local_video, "probe_audio", lambda path: PROBE)
    return isolate_application_storage


def upload():
    file = UploadFile(filename="example.mp4", file=BytesIO(DATA))
    return asyncio.run(upload_local_video(file))


def sweep(engine):
    options = StorageOptimizeRequestDTO(
        clean_orphan_media=True, clean_temp_files=True,
        compact_playback_copies=False, backfill_thumbnails=False,
        clean_tts_cache=False, clean_db_backups=False, vacuum_database=False,
    )
    with Session(engine) as session:
        return storage_service.optimize_storage(session, options)


def check_committed_source(engine, job_id):
    with Session(engine) as session:
        job = session.get(Job, job_id)
        assert job is not None and job.kind == "local_ingest"
        assert job.status == "queued"
        path = media_root() / json.loads(job.payload_json)["file_relative_path"]
        assert path.resolve().is_relative_to(media_root() / "local")
        assert path.read_bytes() == DATA


def check_writer_lock(engine):
    # Independent connection, same physical DB. Only SQLITE_BUSY is evidence.
    with closing(sqlite3.connect(engine.url.database, timeout=0)) as other:
        with pytest.raises(sqlite3.OperationalError) as exc:
            other.execute("BEGIN IMMEDIATE")
        assert exc.value.sqlite_errorcode == sqlite3.SQLITE_BUSY


@pytest.mark.parametrize("name", [".upload-staging", "local"])
def test_misconfigured_temp_directory_cannot_sweep_media(engine, monkeypatch, name):
    directory = media_root() / name
    directory.mkdir(parents=True, exist_ok=True)
    private = directory / "private.raw"
    private.write_bytes(DATA)
    monkeypatch.setattr(audio_service, "TEMP_DIR", directory)
    assert audio_service.cleanup_orphaned_temp_files() == (0, 0)
    assert private.read_bytes() == DATA
    with pytest.raises(AppException) as caught:
        audio_service.ensure_temp_dir()
    assert caught.value.code == "INVALID_TEMP_PATH"


def test_bytes_survive_maintenance_during_probe(engine, monkeypatch):
    ready, release = Event(), Event()

    def probe(path):
        assert path.read_bytes() == DATA
        ready.set()
        assert release.wait(TIMEOUT)
        assert path.read_bytes() == DATA
        return PROBE

    monkeypatch.setattr(local_video, "probe_audio", probe)
    with ThreadPoolExecutor(max_workers=1) as pool:
        pending = pool.submit(upload)
        try:
            assert ready.wait(TIMEOUT)
            sweep(engine)
        finally:
            release.set()
        check_committed_source(engine, pending.result(timeout=TIMEOUT).job_id)


def test_bytes_survive_upload_after_owner_transaction(engine, monkeypatch):
    # Gate on the end of the transaction, independent of the listing strategy.
    ready, release = Event(), Event()
    original = Session.rollback

    def rollback(session):
        original(session)
        if not ready.is_set():
            ready.set()
            assert release.wait(TIMEOUT)

    monkeypatch.setattr(Session, "rollback", rollback)
    with ThreadPoolExecutor(max_workers=1) as pool:
        pending = pool.submit(sweep, engine)
        try:
            assert ready.wait(TIMEOUT)
            accepted = upload()
            check_committed_source(engine, accepted.job_id)
        finally:
            release.set()
        pending.result(timeout=TIMEOUT)
    check_committed_source(engine, accepted.job_id)


def test_optimizer_can_finish_while_upload_is_still_being_validated(engine, monkeypatch):
    staged = Event()
    resume = Event()
    orphan = media_root() / "local" / "unowned.webm"
    orphan.parent.mkdir(parents=True, exist_ok=True)
    orphan.write_bytes(b"orphan")
    stale = audio_service.ensure_temp_dir() / "unused.raw"
    stale.write_bytes(b"stale")

    def paused_probe(path):
        path = Path(path).resolve()
        # Confirm private staging before allowing any maintenance.
        assert path.is_relative_to(media_root() / ".upload-staging")
        assert not path.is_relative_to(audio_service.TEMP_DIR.resolve())
        assert path.read_bytes() == DATA
        staged.set()
        assert resume.wait(TIMEOUT), "validation was never released"
        assert path.read_bytes() == DATA
        return PROBE

    monkeypatch.setattr(local_video, "probe_audio", paused_probe)
    with ThreadPoolExecutor(max_workers=1) as pool:
        pending = pool.submit(upload)
        try:
            if not staged.wait(TIMEOUT):
                pending.result(timeout=TIMEOUT)  # surface the worker exception
                pytest.fail("upload did not reach validation")
            result = sweep(engine)
            assert result.removed_orphan_files == 1
            assert result.removed_temp_files == 1
            assert not orphan.exists() and not stale.exists()
        finally:
            resume.set()
        accepted = pending.result(timeout=TIMEOUT)
    check_committed_source(engine, accepted.job_id)


def test_publication_and_worker_handoff_use_the_right_order(engine, monkeypatch):
    original_replace = Path.replace
    original_put = job_runner.queue.put_nowait
    published = []
    visible = []

    def observed_replace(source, target):
        if Path(target).resolve().parent == media_root() / "local":
            check_writer_lock(engine)
            published.append(Path(target))
        return original_replace(source, target)

    def observed_put(job_id):
        # Independent session at the earliest point the worker can see the ID.
        check_committed_source(engine, job_id)
        visible.append(job_id)
        return original_put(job_id)

    monkeypatch.setattr(Path, "replace", observed_replace)
    monkeypatch.setattr(job_runner.queue, "put_nowait", observed_put)
    accepted = upload()
    assert len(published) == 1
    assert visible == [accepted.job_id]
    assert accepted.status == "queued"


@pytest.mark.parametrize("status", ["queued", "running", "failed"])
def test_sweep_rechecks_ownership_after_listing(engine, monkeypatch, status):
    # The proposed pure listing helper returns paths; it never decides ownership.
    original_list = storage_service._list_local_candidates
    local = media_root() / "local"
    local.mkdir(parents=True, exist_ok=True)
    source = local / "recoverable.mp4"
    protected = MediaFiles(source).owned()
    for path in protected:
        path.write_bytes(b"preserve")
    orphan = local / "discard.webm"
    orphan.write_bytes(b"old")
    calls = []

    def list_then_register(directory):
        candidates = original_list(directory).copy()
        assert set(protected).union({orphan}) <= set(candidates)
        with Session(engine) as other:
            other.add(Job(
                client_request_id="fixture-import", request_hash="fixture-hash",
                kind="local_ingest", status=status,
                payload_json=json.dumps({"file_relative_path": "local/recoverable.mp4"}),
            ))
            other.commit()
        calls.append(True)
        return candidates

    monkeypatch.setattr(storage_service, "_list_local_candidates", list_then_register)
    # Verify serialization at the removal of a deliberately unowned fixture.
    original_unlink = Path.unlink
    guarded = []

    def observed_unlink(path, *args, **kwargs):
        if path == orphan:
            check_writer_lock(engine)
            guarded.append(path)
        return original_unlink(path, *args, **kwargs)

    monkeypatch.setattr(Path, "unlink", observed_unlink)
    if status == "failed":
        result = sweep(engine)
        assert result.removed_orphan_files == 1
        assert result.bytes_freed == len(b"old")
        assert guarded == [orphan]
        assert not orphan.exists()
    else:
        with pytest.raises(AppException) as exc:
            sweep(engine)
        assert (exc.value.status_code, exc.value.code) == (409, "STORAGE_BUSY")
        assert orphan.read_bytes() == b"old"
    assert calls == [True]
    for path in protected:
        assert path.read_bytes() == b"preserve"


def test_full_queue_cleans_only_unpublished_upload(engine):
    job_runner.queue.put_nowait("fixture-occupying-slot")
    with pytest.raises(AppException) as exc:
        upload()
    assert (exc.value.status_code, exc.value.code) == (429, "QUEUE_FULL")
    with Session(engine) as session:
        assert session.exec(select(Job)).all() == []
    for subdir in (".upload-staging", "local"):
        assert not any(path.is_file() for path in (media_root() / subdir).rglob("*"))


def test_acknowledgement_failure_preserves_committed_source(engine, monkeypatch):
    seen = []

    def failed_notification(job_id):
        check_committed_source(engine, job_id)
        seen.append(job_id)
        raise RuntimeError("fixture: worker notification unavailable")

    monkeypatch.setattr(job_runner.queue, "put_nowait", failed_notification)
    try:
        upload()
    except (AppException, RuntimeError):
        pass  # API error mapping may vary; assert the durable recovery state.
    assert len(seen) == 1
    check_committed_source(engine, seen[0])


def test_upload_commits_between_inventory_and_cleanup(engine, monkeypatch):
    original_list = storage_service._list_local_candidates
    local = media_root() / "local"
    local.mkdir(parents=True, exist_ok=True)
    orphan = local / "abandoned.webm"
    orphan.write_bytes(b"old")
    admitted = []

    def list_then_upload(directory):
        candidates = original_list(directory).copy()
        assert orphan in candidates
        admitted.append(upload().job_id)
        return candidates

    monkeypatch.setattr(storage_service, "_list_local_candidates", list_then_upload)
    with pytest.raises(AppException) as exc:
        sweep(engine)
    assert (exc.value.status_code, exc.value.code) == (409, "STORAGE_BUSY")
    assert orphan.read_bytes() == b"old"
    assert len(admitted) == 1
    check_committed_source(engine, admitted[0])


def test_failed_job_insert_leaves_no_runnable_job_or_permanent_media(engine):
    from sqlalchemy.exc import IntegrityError

    # Abort the actual INSERT in the test DB. The public response may wrap it.
    table = Job.__table__.name
    with engine.begin() as conn:
        conn.exec_driver_sql(
            f'CREATE TRIGGER refuse_fixture_job BEFORE INSERT ON "{table}" '
            "BEGIN SELECT RAISE(ABORT, 'fixture rejects job'); END"
        )
    with pytest.raises((IntegrityError, AppException)):
        upload()
    assert job_runner.queue.empty()
    with Session(engine) as session:
        assert session.exec(select(Job)).all() == []
    # A rollback can leave an unclaimed final name; a normal sweep must reclaim it.
    sweep(engine)
    for subdir in (".upload-staging", "local"):
        assert not any(path.is_file() for path in (media_root() / subdir).rglob("*"))


def test_cancellation_during_stream_closes_file(engine, monkeypatch):
    file = UploadFile(filename="cancel.webm", file=BytesIO(DATA))
    blocks = iter([DATA])

    async def interrupted(_):
        if block := next(blocks, None):
            return block
        raise asyncio.CancelledError()

    monkeypatch.setattr(file, "read", interrupted)
    with pytest.raises(asyncio.CancelledError):
        asyncio.run(upload_local_video(file))
    assert file.file.closed and job_runner.queue.empty()
    assert not any(p.is_file() for p in media_root().rglob("*"))


def test_move_failure_never_admits_job(engine, monkeypatch):
    def denied(*_):
        raise PermissionError("locked destination")

    monkeypatch.setattr(Path, "replace", denied)
    with pytest.raises(AppException) as caught:
        upload()
    assert caught.value.code == "MEDIA_PUBLISH_FAILED"
    with Session(engine) as session:
        assert not session.exec(select(Job)).all()
    assert job_runner.queue.empty()
    assert not any(p.is_file() for p in media_root().rglob("*"))


@pytest.mark.parametrize("committed", [True, False])
def test_commit_error_reconciles_through_fresh_session(engine, monkeypatch, committed):
    commit = Session.commit

    def uncertain(session):
        if committed:
            commit(session)
        raise RuntimeError("lost commit acknowledgement")

    monkeypatch.setattr(Session, "commit", uncertain)
    if committed:
        accepted = upload()
        check_committed_source(engine, accepted.job_id)
        assert job_runner.queue.get_nowait() == accepted.job_id
    else:
        with pytest.raises(RuntimeError, match="lost commit"):
            upload()
        assert job_runner.queue.empty()
        assert sweep(engine).removed_orphan_files == 1


@pytest.mark.parametrize("restart", [True, False])
def test_full_after_commit_recovers_exactly_once(engine, monkeypatch, restart):
    from backend.app.services.jobs import JobRunner
    from backend.app.routers import local_videos

    runner = JobRunner(engine_override=engine)
    monkeypatch.setattr(local_videos, "job_runner", runner)
    called = []
    complete = Event()

    def handle(job_id, payload, progress):
        assert (media_root() / payload["file_relative_path"]).read_bytes() == DATA
        called.append(job_id)
        complete.set()
        return {}

    def full(job_id):
        check_committed_source(engine, job_id)
        raise queue.Full

    runner.register_handler("local_ingest", handle)
    monkeypatch.setattr(runner.queue, "put_nowait", full)
    if not restart:
        runner.start()
    try:
        accepted = upload()
        if restart:
            check_committed_source(engine, accepted.job_id)
            runner = JobRunner(engine_override=engine)
            runner.register_handler("local_ingest", handle)
            runner.start()
        assert complete.wait(TIMEOUT)
    finally:
        runner.stop()
    job = runner.get_job(accepted.job_id)
    assert job.status == "succeeded"
    assert runner.resume_local_job(job.id).id == job.id
    replay, created = runner.enqueue_job(job.kind, job.client_request_id, json.loads(job.payload_json))
    assert not created and replay.id == job.id and runner.queue.empty()
    runner._execute_job(job.id)
    assert called == [job.id]


def test_http_contract_and_busy_even_without_orphan_cleanup(engine):
    from fastapi.testclient import TestClient
    from backend.app.main import app

    client = TestClient(app)
    upload_body = {"video_file": ("sample.webm", DATA, "video/webm")}
    accepted = client.post("/api/videos/upload", files=upload_body)
    assert accepted.status_code == 202
    check_committed_source(engine, accepted.json()["job_id"])
    full = client.post("/api/videos/upload", files=upload_body)
    assert full.status_code == 429 and full.json()["error"]["code"] == "QUEUE_FULL"
    stale = audio_service.ensure_temp_dir() / "stale.wav"
    stale.write_bytes(DATA)
    busy = client.post("/api/storage/optimize", json={"clean_orphan_media": False})
    assert busy.status_code == 409 and busy.json()["error"]["code"] == "STORAGE_BUSY"
    assert stale.read_bytes() == DATA


def test_cleanup_first_forces_upload_to_wait_for_unlink(engine, monkeypatch):
    from sqlalchemy import event

    local = media_root() / "local"
    local.mkdir(parents=True)
    orphan = local / "old.mp4"
    orphan.write_bytes(b"old")
    deleting, release, waiting = Event(), Event(), Event()
    unlink = Path.unlink

    def paused(path, *args, **kwargs):
        if path == orphan:
            check_writer_lock(engine)
            deleting.set()
            assert release.wait(TIMEOUT)
        return unlink(path, *args, **kwargs)

    @event.listens_for(engine, "before_cursor_execute")
    def before(conn, cursor, statement, parameters, context, many):
        if deleting.is_set() and statement == "BEGIN IMMEDIATE":
            waiting.set()

    monkeypatch.setattr(Path, "unlink", paused)
    with ThreadPoolExecutor(max_workers=2) as pool:
        cleaning = pool.submit(sweep, engine)
        try:
            assert deleting.wait(TIMEOUT)
            importing = pool.submit(upload)
            assert waiting.wait(TIMEOUT)
            assert not importing.done() and job_runner.queue.empty()
        finally:
            release.set()
        assert cleaning.result(TIMEOUT).removed_orphan_files == 1
        check_committed_source(engine, importing.result(TIMEOUT).job_id)


def test_replaced_identity_and_private_writers_survive(engine, monkeypatch):
    source = media_root() / "local" / "same-name.webm"
    source.parent.mkdir(parents=True)
    source.write_bytes(b"before")
    listing = storage_service._list_local_candidates
    active = audio_service.recording_directory("fixture") / "test.wav"
    active.write_bytes(DATA)
    staged = media_root() / ".upload-staging" / "remux.pending.mp4"
    staged.parent.mkdir()
    staged.write_bytes(DATA)

    def switch(directory):
        candidates = listing(directory)
        source.unlink()
        source.write_bytes(DATA)
        return candidates

    monkeypatch.setattr(storage_service, "_list_local_candidates", switch)
    assert sweep(engine).removed_orphan_files == 0
    job_runner._recover_interrupted_jobs()
    for path in (source, active, staged):
        assert path.read_bytes() == DATA


def test_invalid_owner_is_not_permission_to_delete(engine):
    source = media_root() / "local" / "uncertain.mp4"
    source.parent.mkdir(parents=True)
    source.write_bytes(DATA)
    with Session(engine) as session:
        session.add(Job(kind="local_ingest", status="failed", payload_json="{",
                        request_hash="fixture", client_request_id="invalid"))
        session.commit()
    assert sweep(engine).removed_orphan_files == 0
    assert source.read_bytes() == DATA


def test_unknown_commit_and_unavailable_reconciliation_retains_bytes(engine, monkeypatch):
    commit = Session.commit

    def lost_ack(session):
        commit(session)
        raise RuntimeError("commit outcome unknown")

    def disconnected(_):
        raise ConnectionError("cannot reconcile immediately")

    monkeypatch.setattr(Session, "commit", lost_ack)
    monkeypatch.setattr(job_runner, "get_job", disconnected)
    with pytest.raises(AppException) as caught:
        upload()
    assert caught.value.code == "JOB_COMMIT_UNKNOWN"
    job_id = caught.value.details["job_id"]
    check_committed_source(engine, job_id)
    assert job_runner._pending == {job_id}
    assert job_runner.queue.empty()


def test_transient_claim_failure_does_not_strand_a_queued_job(engine, monkeypatch):
    from sqlalchemy.exc import OperationalError
    from backend.app.services.jobs import JobRunner
    from backend.app.routers import local_videos

    runner = JobRunner(engine_override=engine)
    monkeypatch.setattr(local_videos, "job_runner", runner)
    attempted, finished = Event(), Event()
    original = runner._execute_job

    def claim(job_id):
        if not attempted.is_set():
            attempted.set()
            raise OperationalError("BEGIN IMMEDIATE", (), sqlite3.OperationalError("busy"))
        original(job_id)

    def handler(job_id, payload, progress):
        finished.set()
        return {}

    runner.register_handler("local_ingest", handler)
    monkeypatch.setattr(runner, "_execute_job", claim)
    runner.start()
    try:
        accepted = upload()
        assert attempted.wait(TIMEOUT)
        assert finished.wait(TIMEOUT)
    finally:
        runner.stop()
    assert runner.get_job(accepted.job_id).status == "succeeded"


def test_hard_links_are_not_reclaimable(engine, tmp_path):
    private = tmp_path / "not-managed"
    private.write_bytes(DATA)
    local = media_root() / "local"
    local.mkdir(parents=True)
    link = local / "hardlink.mp4"
    link.hardlink_to(private)
    assert sweep(engine).removed_orphan_files == 0
    assert link.read_bytes() == private.read_bytes() == DATA


def test_duplicate_http_upload_reuses_job_and_rejects_different_content(engine):
    from fastapi.testclient import TestClient
    from backend.app.main import app

    def send(content):
        return TestClient(app).post("/api/videos/upload", data={"client_request_id": "one-selection"},
                                    files={"video_file": ("retry.mp4", content, "video/mp4")})

    first = send(DATA)
    assert first.status_code == 202 and not first.json()["cached"]
    retry = send(DATA)
    assert retry.status_code == 202 and retry.json()["cached"]
    assert retry.json()["job_id"] == first.json()["job_id"]
    changed = send(b"changed bytes")
    assert changed.status_code == 409 and changed.json()["error"]["code"] == "IDEMPOTENCY_CONFLICT"
    check_committed_source(engine, first.json()["job_id"])
    assert len(list((media_root() / "local").iterdir())) == job_runner.queue.qsize() == 1
    assert not list((media_root() / ".upload-staging").iterdir())


def test_discard_never_loses_shared_or_rolled_back_bytes(engine):
    from sqlalchemy.exc import IntegrityError
    from backend.app.routers.jobs import get_recoverable_local_imports

    source = media_root() / "local" / "saved.mp4"
    source.parent.mkdir(parents=True)
    source.write_bytes(DATA)
    with Session(engine) as db:
        job = Job(kind="local_ingest", client_request_id="first", request_hash="fixture", status="failed",
                  payload_json=json.dumps({"file_relative_path": "local/saved.mp4"}))
        other = Job(kind="local_ingest", client_request_id="other", request_hash="fixture", status="failed",
                    payload_json=job.payload_json)
        db.add_all([job, other])
        db.commit()
        job_id = job.id
        with pytest.raises(AppException) as blocked:
            job_runner.discard_local_import(job_id)
        assert blocked.value.code == "IMPORT_IN_USE"
        other.payload_json = "{"
        db.add(other)
        db.commit()
        assert [entry.id for entry in get_recoverable_local_imports()] == [job_id]
        db.delete(other)
        db.commit()
    with engine.begin() as conn:
        conn.exec_driver_sql("CREATE TRIGGER refuse_delete BEFORE DELETE ON job "
                             "BEGIN SELECT RAISE(ABORT, 'fixture refuses delete'); END")
    with pytest.raises(IntegrityError):
        job_runner.discard_local_import(job_id)
    assert job_runner.get_job(job_id).status == "failed" and source.read_bytes() == DATA
