"""Transactional updates to videos, their transcripts and owned media."""

from sqlalchemy import delete, or_, text, update
from sqlmodel import Session, func, select

from backend.app.errors import AppException
from backend.app.models import (
    Job, LocalVideoMedia, ReferenceAnalysisCache, ReviewEvidence, Segment, ShadowingAttempt,
    TranscriptRevision, TutorCache, Video, VocabularyCache, utc_now,
)
from backend.app.schemas import VideoProgressResponseDTO
from backend.app.services.aligner import normalize_text
from backend.app.services.audio_service import safe_cleanup
from backend.app.services.media_files import MediaFiles, local_media_path
from backend.app.services.reviews import retire_reference


def update_progress(session: Session, video_id: int, segment_id: int) -> VideoProgressResponseDTO:
    video = session.get(Video, video_id)
    if not video:
        raise AppException(
            code="VIDEO_NOT_FOUND",
            message=f"Video {video_id} not found.",
            status_code=404,
            retryable=False,
        )

    # Validate segment ownership
    seg = session.exec(
        select(Segment).where(
            Segment.id == segment_id,
            Segment.video_id == video_id,
        )
    ).first()

    if not seg:
        raise AppException(
            code="INVALID_SEGMENT_ID",
            message=f"Segment {segment_id} does not belong to video {video_id}.",
            status_code=400,
            retryable=False,
            details={"video_id": video_id, "segment_id": segment_id},
        )

    now = utc_now()
    video.last_segment_id = segment_id
    video.last_opened_at = now
    session.add(video)
    session.commit()
    return VideoProgressResponseDTO(
        last_segment_id=segment_id,
        last_opened_at=now,
    )


def remove_video(session: Session, video_id: int) -> dict:
    """Remove a video, its practice history, caches, and any owned local media."""
    session.execute(text("BEGIN IMMEDIATE"))
    video = session.get(Video, video_id)
    if not video:
        raise AppException(
            code="VIDEO_NOT_FOUND",
            message="This video has already been removed from your library.",
            status_code=404,
        )

    removed_segment_ids = session.exec(select(Segment.id).where(Segment.video_id == video_id)).all()
    related_jobs = session.exec(select(Job.id, Job.status).where(or_(
        func.json_extract(Job.payload_json, "$.segment_id").in_(removed_segment_ids),
        func.json_extract(Job.payload_json, "$.source_key") == video.source_key,
        Job.id.in_(select(ShadowingAttempt.job_id).where(ShadowingAttempt.segment_id.in_(removed_segment_ids))),
    ))).all()
    if any(state in {"queued", "running"} for _, state in related_jobs):
        raise AppException(code="VIDEO_BUSY", message="This video is still being processed. Wait for it to finish, then remove it.", status_code=409)
    job_ids = [job_id for job_id, _ in related_jobs]
    media = session.get(LocalVideoMedia, video_id)
    local_paths = []
    if media:
        try:
            original = local_media_path(media.file_relative_path)
            local_paths.extend(MediaFiles(original).owned())
        except AppException:
            pass
        session.delete(media)

    segment_ids = select(Segment.id).where(Segment.video_id == video_id)
    # Transfer checks on a different clip retain their own attempt history.
    # Retire only their connection to the deleted lesson and its statistics.
    session.exec(update(ReviewEvidence).where(ReviewEvidence.source_segment_id.in_(segment_ids))
                 .values(superseded=True, source_segment_id=None, source_revision_id=None))
    session.exec(delete(TutorCache).where(TutorCache.segment_id.in_(segment_ids)))
    session.exec(delete(VocabularyCache).where(VocabularyCache.segment_id.in_(segment_ids)))
    # Break the progress pointer before removing the segment it references.
    video.last_segment_id = None
    session.add(video)
    session.flush()
    # ORM relationships remove each segment's attempts and practice sessions.
    session.delete(video)
    session.flush()
    if job_ids:
        session.exec(delete(Job).where(Job.id.in_(job_ids)))
    session.commit()

    safe_cleanup(*local_paths)
    return {"deleted": True, "video_id": video_id, "segment_ids": removed_segment_ids}


def revise_transcript(session: Session, segment_id: int, previous_text: str, new_text: str) -> int:
    session.execute(text("BEGIN IMMEDIATE"))
    segment = session.get(Segment, segment_id)
    if segment is None:
        raise AppException(code="RESOURCE_NOT_FOUND", message="Sentence not found.", status_code=404)
    updated = new_text.strip()
    if not normalize_text(updated).display_tokens:
        raise AppException(code="EMPTY_SENTENCE", message="Enter a sentence containing words.", status_code=422)
    if segment.text != previous_text:
        raise AppException(code="TRANSCRIPT_CHANGED", message="This sentence has been edited. Reload it before saving.", status_code=409)
    if updated != segment.text:
        active = session.exec(select(Job.id).where(Job.kind == "shadowing", Job.status.in_(["queued", "running"]),
                              func.json_extract(Job.payload_json, "$.segment_id") == segment_id)).first()
        if active:
            raise AppException(code="VIDEO_BUSY", message="Wait for the speaking evaluation before editing.", status_code=409)
        session.add(TranscriptRevision(segment_id=segment_id, previous_text=segment.text))
        retire_reference(session, segment_id)
        segment.text = updated
        segment.completed_at = segment.revealed_at = None
        segment.reference_words_json = segment.reference_words_version = segment.reference_speech_seconds = None
        for model in (TutorCache, VocabularyCache, ReferenceAnalysisCache):
            session.exec(delete(model).where(model.segment_id == segment_id))
        session.add(segment)
        session.commit()
    return segment.video_id
