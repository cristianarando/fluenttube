import hashlib
import uuid
from typing import Annotated
from pathlib import Path
from fastapi import APIRouter, Depends, File, Form, UploadFile
from fastapi.responses import FileResponse
from starlette.concurrency import run_in_threadpool
from sqlmodel import Session
from backend.app.database import get_session
from backend.app.errors import AppException
from backend.app.models import LocalVideoMedia
from backend.app.schemas import IngestResponseDTO
from backend.app.services.audio_service import safe_cleanup
from backend.app.services.jobs import job_runner
from backend.app.services.local_video import prepare_local_upload, local_playback_path
from backend.app.services.media_files import MediaFiles, local_media_path

router = APIRouter(tags=["local videos"])


@router.post("/videos/upload", response_model=IngestResponseDTO, status_code=202)
async def upload_local_video(
    video_file: UploadFile = File(...),
    client_request_id: Annotated[str | None, Form(min_length=1, max_length=128)] = None,
):
    payload, staged = await prepare_local_upload(video_file, uuid.uuid4().hex)
    try:
        identity = None
        if client_request_id:
            # Fingerprint the validated bytes before taking the database lock.
            # A second selection has a new ID even for the same video.
            def fingerprint():
                with staged.open("rb") as source:
                    return hashlib.file_digest(source, "sha256").hexdigest()

            identity = {"content": await run_in_threadpool(fingerprint), "title": payload["title"],
                        "extension": Path(payload["file_relative_path"]).suffix}
        job, created = await run_in_threadpool(
            job_runner.enqueue_job, "local_ingest", client_request_id or str(uuid.uuid4()), payload,
            request_identity=identity, staged_source=staged,
        )
    finally:
        # Only the runner can publish. A final name may already have a durable owner.
        safe_cleanup(staged)
    return IngestResponseDTO(job_id=job.id, status=job.status, cached=not created)


@router.get("/videos/{video_id}/media")
@router.head("/videos/{video_id}/media", include_in_schema=False)
def get_local_video(video_id: int, session: Session = Depends(get_session)):
    media = session.get(LocalVideoMedia, video_id)
    if not media:
        raise AppException(code="LOCAL_MEDIA_NOT_FOUND", message="No local video was found.", status_code=404)
    path = local_playback_path(local_media_path(media.file_relative_path))
    response = FileResponse(
        path,
        media_type="video/webm" if path.suffix.lower() == ".webm" else "video/mp4",
        filename=f"video-{video_id}{path.suffix}",
        content_disposition_type="inline",
        headers={"Cache-Control": "private, no-cache"},
    )
    response.chunk_size = 1024 * 1024
    return response


@router.get("/videos/{video_id}/thumbnail")
def thumbnail(video_id: int, session: Session = Depends(get_session)):
    media = session.get(LocalVideoMedia, video_id)
    if media is None:
        raise AppException(code="RESOURCE_NOT_FOUND", message="No preview is available.", status_code=404)
    return FileResponse(local_media_path(str(MediaFiles(Path(media.file_relative_path)).thumbnail)), media_type="image/jpeg")
