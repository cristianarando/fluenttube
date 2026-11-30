from fastapi import APIRouter, Depends, Query, status
from sqlmodel import Session

from backend.app.database import get_session
from backend.app.schemas import (
    PaginatedResponse, TranscriptCorrection, VideoDetailDTO, VideoProgressResponseDTO,
    VideoProgressUpdateDTO, VideoSummaryDTO,
)
from backend.app.services import library_commands, library_queries

router = APIRouter(tags=["videos"])


@router.get(
    "/videos",
    response_model=PaginatedResponse[VideoSummaryDTO],
)
def list_videos(
    limit: int = Query(default=50, ge=1, le=100),
    offset: int = Query(default=0, ge=0),
    session: Session = Depends(get_session),
) -> PaginatedResponse[VideoSummaryDTO]:
    return library_queries.list_videos(session, limit, offset)


@router.get(
    "/videos/{id}",
    response_model=VideoDetailDTO,
)
def get_video_detail(
    id: int,
    session: Session = Depends(get_session),
) -> VideoDetailDTO:
    return library_queries.video_detail(session, id)


@router.patch(
    "/videos/{id}/progress",
    response_model=VideoProgressResponseDTO,
)
def update_video_progress(
    id: int,
    payload: VideoProgressUpdateDTO,
    session: Session = Depends(get_session),
) -> VideoProgressResponseDTO:
    return library_commands.update_progress(session, id, payload.last_segment_id)


@router.delete("/videos/{id}", status_code=status.HTTP_200_OK)
def delete_video(id: int, session: Session = Depends(get_session)) -> dict:
    """Remove a video, its practice history, caches, and any owned local media."""
    return library_commands.remove_video(session, id)


@router.patch("/segments/{segment_id}/transcript", response_model=VideoDetailDTO)
def correct_transcript(segment_id: int, body: TranscriptCorrection, session: Session = Depends(get_session)):
    video_id = library_commands.revise_transcript(session, segment_id, body.previous_text, body.text)
    return library_queries.video_detail(session, video_id)


@router.get("/videos/{video_id}/mistakes")
def practice_mistakes(video_id: int, session: Session = Depends(get_session)):
    """Most recently encountered difficulties, once per sentence in this video."""
    return {"segment_ids": library_queries.mistake_ids(session, video_id)}
