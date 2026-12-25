"""Download a consistent local library snapshot, including the requesting browser's drafts."""
from contextlib import closing
import json
import mmap
import os
import sqlite3
import stat
import tempfile
import zipfile
from pathlib import Path

from fastapi import APIRouter, Depends
from fastapi.responses import FileResponse
from pydantic import BaseModel, Field
from sqlalchemy import text
from sqlmodel import Session, select
from starlette.background import BackgroundTask

from backend.app.config import settings
from backend.app.database import get_session
from backend.app.errors import AppException
from backend.app.models import Job
from backend.app.services.backup_format import BROWSER_FORMAT, FORMAT, snapshot_sources, validate_browser
from backend.app.services.media_files import MediaFiles, media_root

router = APIRouter(tags=["backup"])


class BrowserProgress(BaseModel):
    drafts: str | None = Field(default=None, max_length=8_000_000)
    preferences: str | None = Field(default=None, max_length=100_000)


def _write_media(output: zipfile.ZipFile, root: Path, path: Path) -> bool:
    """Refuse links on sources and sidecars. Stream the same file we checked."""
    if path.resolve() != path or path.is_symlink():
        raise ValueError("Redirected media.")
    try:
        before = path.lstat()
    except FileNotFoundError:
        return False
    if not stat.S_ISREG(before.st_mode) or before.st_nlink != 1:
        raise ValueError("Not a regular private file.")
    with path.open("rb") as handle:
        if not os.path.samestat(before, os.fstat(handle.fileno())):
            raise ValueError("Media changed during backup.")
        with output.open("media/" + path.relative_to(root).as_posix(), "w", force_zip64=True) as entry:
            while block := handle.read(1024 * 1024):
                entry.write(block)
        after = os.fstat(handle.fileno())
        if (after.st_size, after.st_mtime_ns) != (before.st_size, before.st_mtime_ns):
            raise ValueError("Media changed during backup.")
    return True


@router.post("/backup")
def download_backup(browser: BrowserProgress, session: Session = Depends(get_session)):
    progress = {"format": BROWSER_FORMAT, **browser.model_dump()}
    try:
        validate_browser(progress)
        if settings.GEMINI_API_KEY and settings.GEMINI_API_KEY in json.dumps(progress):
            raise ValueError("Sensitive progress.")
    except (ValueError, RecursionError) as error:
        raise AppException(code="BACKUP_PROGRESS", status_code=422,
                           message="Check the contents of your saved drafts and preferences.") from error
    work = tempfile.TemporaryDirectory(prefix="fluenttube-backup-")
    try:
        folder = Path(work.name)
        database = folder / "library.db"
        archive = folder / "fluenttube-backup.zip"
        session.execute(text("BEGIN IMMEDIATE"))
        if session.exec(select(Job.id).where(Job.status.in_(["running", "queued"]))).first():
            raise AppException(code="BACKUP_BUSY", message="Let the current import or evaluation finish, then download your backup.", status_code=409)
        db_path = Path(session.get_bind().url.database).resolve()
        with closing(sqlite3.connect(db_path.as_uri() + "?mode=ro", uri=True)) as source, closing(sqlite3.connect(database)) as destination:
            source.backup(destination)
            paths = snapshot_sources(destination)
            # Remove absolute recording paths from the copy only. No active job
            # can depend on these removed recordings. Rebuild to drop free pages.
            destination.execute("PRAGMA journal_mode=DELETE")
            destination.execute("""
                UPDATE job SET payload_json=json_remove(payload_json, '$.wav_path')
                WHERE kind='shadowing' AND json_valid(payload_json)
            """)
            destination.commit()
            destination.execute("VACUUM")
        # Historic diagnostics may contain credentials from an older provider.
        # Never modify the user's database or silently remove their history.
        if settings.GEMINI_API_KEY:
            with database.open("rb") as handle, mmap.mmap(handle.fileno(), 0, access=mmap.ACCESS_READ) as snapshot:
                if snapshot.find(settings.GEMINI_API_KEY.encode()) >= 0:
                    raise AppException(code="BACKUP_SENSITIVE", status_code=409,
                                       message="The snapshot contains a configured credential. Review it before exporting.")
        root = media_root()
        with zipfile.ZipFile(archive, "w", allowZip64=True) as output:
            output.write(database, "library.db", compress_type=zipfile.ZIP_DEFLATED)
            output.writestr("browser.json", json.dumps(progress))
            missing = []
            for relative in sorted(paths):
                source = root / relative
                for path in MediaFiles(source).for_backup():
                    if not _write_media(output, root, path) and path == source:
                        missing.append(relative)
            output.writestr("media-report.json", json.dumps({"missing_sources": missing}, indent=2))
            output.writestr("format.txt", FORMAT)
        session.rollback()
        return FileResponse(archive, filename="fluenttube-backup.zip", media_type="application/zip",
                            background=BackgroundTask(work.cleanup))
    except (OSError, RuntimeError, ValueError, sqlite3.DatabaseError) as error:
        session.rollback()
        work.cleanup()
        raise AppException(code="BACKUP_MEDIA_PATH", status_code=409,
                           message="The library or its media could not be verified. Check the files and try again.") from error
    except BaseException:
        session.rollback()
        work.cleanup()
        raise
