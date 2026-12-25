"""Time a fixed inventory and restart without accepting any library path."""
from contextlib import closing
import json
import os
from pathlib import Path
import sqlite3
import sys
import tempfile
from time import perf_counter
import tracemalloc


def measure(root: Path):
    # Resolve the checkout at the current working directory for baseline comparisons.
    sys.path.insert(0, str(Path.cwd()))
    os.environ.update(DATABASE_URL="sqlite:///" + (root / "profile.db").as_posix(),
                      MEDIA_ROOT=str(root / "media"), FLUENTTUBE_TEMP_DIR=str(root / "temp"),
                      MODEL_CACHE_DIR=str(root / "models"), TUTOR_ENABLED="false",
                      GEMINI_API_KEY="", HF_HUB_OFFLINE="1", LOCAL_ONLY="true")
    from sqlalchemy import event
    from sqlmodel import Session
    from backend.app.database import engine, init_db
    from backend.app.models import Job
    from backend.app.schemas import StorageOptimizeRequestDTO
    from backend.app.services import storage_service, audio_service
    from backend.app.services.jobs import JobRunner
    from backend.app.services.media_files import media_root

    audio_service.TEMP_DIR = root / "temp"
    assert Path(engine.url.database).resolve().parent == root and media_root().parent == root
    assert not list(root.iterdir())
    init_db(engine)
    local = media_root() / "local"
    local.mkdir(parents=True)
    count = 2000
    for index in range(count):
        (local / f"orphan-{index}.webm").write_bytes(b"fixture")
    payload = json.dumps({"file_relative_path": "local/owned.mp4"})
    (local / "owned.mp4").write_bytes(b"saved")
    with Session(engine) as db:
        db.add(Job(kind="local_ingest", status="failed", request_hash="test",
                   payload_json=payload, client_request_id="saved"))
        db.commit()

    marks = []
    @event.listens_for(engine, "after_cursor_execute")
    def began(conn, cursor, statement, parameters, context, many):
        if statement == "BEGIN IMMEDIATE":
            marks.append(perf_counter())

    @event.listens_for(engine, "rollback")
    def end(conn):
        if len(marks) == 1:
            marks.append(perf_counter())

    options = StorageOptimizeRequestDTO(clean_orphan_media=True, clean_temp_files=False,
                                        compact_playback_copies=False, clean_db_backups=False,
                                        backfill_thumbnails=False, vacuum_database=False)
    tracemalloc.start()
    start = perf_counter()
    with Session(engine) as db:
        result = storage_service.optimize_storage(db, options)
    elapsed = perf_counter() - start
    peak = tracemalloc.get_traced_memory()[1]
    tracemalloc.stop()
    assert result.removed_orphan_files == count and result.bytes_freed == 7 * count
    assert (local / "owned.mp4").read_bytes() == b"saved"
    with Session(engine) as db:
        for i in range(8):
            (local / f"{i}.mp4").write_bytes(b"saved")
            db.add(Job(kind="local_ingest", status="running", request_hash="test",
                       payload_json=json.dumps({"file_relative_path": f"local/{i}.mp4"}),
                       client_request_id=f"recover-{i}"))
        db.commit()
    runner = JobRunner(max_waiting=8, engine_override=engine)
    runner.register_handler("local_ingest", lambda *args: {})
    start = perf_counter()
    runner._recover_interrupted_jobs()
    recovery = perf_counter() - start
    assert runner.queue.qsize() == 8
    engine.dispose()
    with closing(sqlite3.connect(root / "profile.db")) as db:
        assert db.execute("PRAGMA integrity_check").fetchone()[0] == "ok"
    print(json.dumps(dict(orphans=count, lock_ms=round((marks[1]-marks[0])*1000, 2),
                          cleanup_ms=round(elapsed*1000, 2), peak_python_bytes=peak,
                          recover_eight_ms=round(recovery*1000, 2))))


if __name__ == "__main__":
    with tempfile.TemporaryDirectory(prefix="ft-measure-") as directory:
        measure(Path(directory).resolve())
