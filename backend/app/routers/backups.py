"""Download a consistent local library snapshot, including the requesting browser's drafts."""
from contextlib import closing
import json
import sqlite3
import tempfile
import zipfile
from pathlib import Path

from fastapi import APIRouter, Depends
from fastapi.responses import FileResponse
from pydantic import BaseModel, Field
from sqlalchemy import text
from sqlmodel import Session, select
from starlette.background import BackgroundTask

from backend.app.database import get_session
from backend.app.errors import AppException
from backend.app.models import Job, LocalVideoMedia
from backend.app.services.media_files import MediaFiles, media_root

router = APIRouter(tags=["backup"])


class BrowserProgress(BaseModel):
    drafts: str | None = Field(default=None, max_length=8_000_000)
    preferences: str | None = Field(default=None, max_length=100_000)


@router.post("/backup")
def download_backup(browser: BrowserProgress, session: Session = Depends(get_session)):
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
        root = media_root()
        paths = set(session.exec(select(LocalVideoMedia.file_relative_path)).all())
        for payload in session.exec(select(Job.payload_json).where(Job.kind == "local_ingest", Job.status == "failed")):
            relative = json.loads(payload).get("file_relative_path")
            if relative:
                paths.add(relative)
        with zipfile.ZipFile(archive, "w", allowZip64=True) as output:
            output.write(database, "library.db", compress_type=zipfile.ZIP_DEFLATED)
            output.writestr("browser.json", json.dumps({"format": "fluenttube-browser-1", **browser.model_dump()}))
            missing = []
            for relative in sorted(paths):
                source = (root / relative).resolve()
                if not source.is_relative_to(root):
                    raise AppException(code="BACKUP_MEDIA_PATH", message="A video path is outside the media library.", status_code=409)
                if not source.is_file():
                    missing.append(relative)
                for path in MediaFiles(source).for_backup():
                    if path.is_file():
                        output.write(path, "media/" + path.relative_to(root).as_posix())
            output.writestr("media-report.json", json.dumps({"missing_sources": missing}, indent=2))
            output.writestr("format.txt", "fluenttube-backup-1")
        session.rollback()
        return FileResponse(archive, filename="fluenttube-backup.zip", media_type="application/zip",
                            background=BackgroundTask(work.cleanup))
    except BaseException:
        session.rollback()
        work.cleanup()
        raise
