"""Exercise built UI and real API in disposable profiles. See docs/verification.md."""
import argparse
from contextlib import contextmanager
from datetime import datetime, timedelta, timezone
import os
from pathlib import Path
import socket
import subprocess
import sys
import tempfile
import threading
import time

import uvicorn


@contextmanager
def serve(folder, build, baseline, restore=False, empty=False):
    from backend.app import database
    from backend.app.config import settings
    from backend.app.main import app
    from backend.app.services import audio_service, jobs, local_video, shadowing_service
    from backend.app.routers import health

    settings.MEDIA_ROOT = str(folder / "media")
    settings.DATABASE_URL = "sqlite:///" + (folder / "library.db").as_posix()
    audio_service.TEMP_DIR = folder / "temp"
    engine = database.get_engine(settings.DATABASE_URL)
    assert Path(engine.url.database).resolve() == folder / "library.db"
    assert all(Path(p).resolve().is_relative_to(folder) for p in (settings.MEDIA_ROOT, audio_service.TEMP_DIR))
    assert Path(settings.MODEL_CACHE_DIR).resolve().is_relative_to(folder.parent)
    database.engine = jobs.job_runner.engine = health.engine = engine
    jobs.default_engine = local_video.default_engine = shadowing_service.default_engine = engine
    if not baseline:
        from backend.app.services import reviews
        reviews.now = lambda: datetime(2026, 1, 1, tzinfo=timezone.utc) + timedelta(days=int((folder / "day").read_text()))
        (folder / "day").write_text("1" if restore else "0")
    if not restore and not empty:
        database.init_db(engine)
        seed(engine, folder)

    with socket.socket() as sock:
        sock.bind(("127.0.0.1", 0))
        origin = f"http://127.0.0.1:{sock.getsockname()[1]}"
        settings.ALLOWED_ORIGINS = [origin]
        server = uvicorn.Server(uvicorn.Config(app, log_level="warning", access_log=False))
        thread = threading.Thread(target=server.run, kwargs={"sockets": [sock]}, daemon=True)
        thread.start()
        deadline = time.monotonic() + 20
        try:
            while not server.started:
                if not thread.is_alive() or time.monotonic() > deadline:
                    raise RuntimeError("Disposable API failed to start")
                thread.join(.05)
            yield origin
        finally:
            server.should_exit = True
            thread.join(15)
            assert not thread.is_alive()
            engine.dispose()


def seed(engine, folder):
    from sqlmodel import Session
    from backend.app.models import LocalVideoMedia, Segment, Video

    directory = folder / "media" / "local"
    directory.mkdir(parents=True)
    with Session(engine) as db:
        for number, (title, sentence, count) in enumerate([
            ("Retrospective", "We could have caught the bag earlier.", 500),
            ("Interview", "I could have explained the trade-off more clearly.", 1),
        ], 1):
            # Silent geometry tests playback and seeking without distributing speech.
            name = f"fixture{number}.mp4"
            subprocess.run(["ffmpeg", "-nostdin", "-v", "error",
                            "-f", "lavfi", "-i", f"color=c=navy:s=160x90:r=2:d={count*2}",
                            "-f", "lavfi", "-i", f"anullsrc=r=16000:cl=mono:d={count*2}",
                            "-c:v", "libx264", "-g", "4", "-c:a", "aac", "-movflags", "+faststart",
                            str(directory / name)], check=True, timeout=45)
            video = Video(source_key=f"local:fixture{number}", title=title,
                          duration_seconds=count*2, transcription_source="local_asr")
            db.add(video)
            db.flush()
            db.add(LocalVideoMedia(video_id=video.id, file_relative_path="local/" + name))
            db.add_all([Segment(video_id=video.id, position=i, start_seconds=2*i,
                                end_seconds=2*i+2, text=sentence, timing_quality="word") for i in range(count)])
        db.commit()


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    modes = parser.add_mutually_exclusive_group()
    modes.add_argument("--empty", action="store_true", help="Run independent English and grammar practice with an empty library.")
    modes.add_argument("--baseline", action="store_true", help="Measure the earlier checkout without the review flow.")
    parser.add_argument("--screenshots", type=Path)
    args = parser.parse_args()
    checkout = Path.cwd()
    sys.path.insert(0, str(checkout))
    with tempfile.TemporaryDirectory(prefix="ft-browser-") as tmp:
        work = Path(tmp).resolve()
        folder = work / "fixture"
        folder.mkdir()
        os.environ.update(DATABASE_URL="sqlite:///" + (folder / "library.db").as_posix(),
                          MEDIA_ROOT=str(folder / "media"), MODEL_CACHE_DIR=str(work / "models"),
                          FLUENTTUBE_TEMP_DIR=str(folder / "temp"), HF_HOME=str(work / "hub"), LOCAL_ONLY="true",
                          HF_HUB_OFFLINE="1", TUTOR_ENABLED="false", GEMINI_API_KEY="",
                          VITE_API_BASE_URL="/api")
        build = work / "dist"
        subprocess.run(["node", "node_modules/vite/bin/vite.js", "build", "--logLevel", "error",
                        "--outDir", str(build)], cwd=checkout / "frontend", check=True, timeout=90)
        # Mount the UI once for all profiles, including a standalone empty-library run.
        from backend.app.main import app
        from fastapi.staticfiles import StaticFiles
        app.mount("/", StaticFiles(directory=build, html=True))
        driver = Path(__file__).with_suffix(".cjs")
        def exercise(origin, mode, profile):
            subprocess.run(["node", str(driver), origin, mode, str(profile),
                            str(args.screenshots.resolve()) if args.screenshots else ""], check=True, timeout=120)
        if args.empty:
            with serve(folder, build, False, empty=True) as origin:
                exercise(origin, "empty", folder)
            return
        with serve(folder, build, args.baseline) as origin:
            exercise(origin, "baseline" if args.baseline else "study", folder)
        if not args.baseline:
            from scripts.restore_backup import restore
            restored = work / "restored"
            restore(folder / "backup.zip", restored)
            assert (restored / "media/local/fixture1.mp4").read_bytes() == (folder / "media/local/fixture1.mp4").read_bytes()
            with serve(restored, build, False, True) as origin:
                exercise(origin, "restore", restored)
            empty = work / "empty"
            empty.mkdir()
            with serve(empty, build, False, empty=True) as origin:
                exercise(origin, "empty", empty)


if __name__ == "__main__":
    main()
