"""Library read models and review queries."""

from sqlalchemy import or_, text
from sqlmodel import Session, col, func, select

from backend.app.errors import AppException
from backend.app.models import DictationAttempt, LocalVideoMedia, Segment, ShadowingAttempt, TranscriptRevision, Video
from backend.app.schemas import PaginatedResponse, SegmentDTO, VideoDetailDTO, VideoSummaryDTO
from backend.app.services.media_files import MediaFiles, local_media_path


def available_media(relative: str | None) -> MediaFiles | None:
    """A database record can outlive its file, particularly after a partial restore."""
    if not relative:
        return None
    try:
        return MediaFiles(local_media_path(relative))
    except (AppException, OSError, ValueError, RuntimeError):
        return None


def list_videos(session: Session, limit: int, offset: int) -> PaginatedResponse[VideoSummaryDTO]:
    stmt = (
        select(
            Video,
            func.count(Segment.id).label("segment_count"),
            func.count(Segment.completed_at).label("completed_count"),
        )
        .outerjoin(Segment, Segment.video_id == Video.id)
        .group_by(Video.id)
        .order_by(col(Video.last_opened_at).desc().nullslast(), col(Video.id).desc())
        .offset(offset)
        .limit(limit)
    )
    rows = session.exec(stmt).all()
    video_ids = [video.id for video, _, _ in rows]
    local_files = dict(session.exec(
        select(LocalVideoMedia.video_id, LocalVideoMedia.file_relative_path)
        .where(LocalVideoMedia.video_id.in_(video_ids))
    ).all())
    files = {vid: media for vid, relative in local_files.items() if (media := available_media(relative))}
    resume_ids = [video.last_segment_id for video, _, _ in rows if video.last_segment_id is not None]
    positions = dict(session.exec(
        select(Segment.id, Segment.position).where(Segment.id.in_(resume_ids))
    ).all())
    items = [
        VideoSummaryDTO(
            id=video.id,
            source_key=video.source_key,
            resume_position=positions.get(video.last_segment_id),
            has_thumbnail=(video.id in files and not files[video.id].thumbnail.is_symlink()
                           and files[video.id].thumbnail.is_file()),
            source_type="local" if video.id in files else "unavailable",
            title=video.title,
            channel=video.channel,
            duration_seconds=video.duration_seconds,
            transcription_source=video.transcription_source,
            segment_count=seg_count,
            completed_count=comp_count,
            last_segment_id=video.last_segment_id,
            created_at=video.created_at,
        )
        for video, seg_count, comp_count in rows
    ]
    total = session.exec(select(func.count(Video.id))).one()
    return PaginatedResponse(items=items, total=total)


def video_detail(session: Session, video_id: int) -> VideoDetailDTO:
    video = session.get(Video, video_id)
    if not video:
        raise AppException(
            code="VIDEO_NOT_FOUND",
            message=f"Video {video_id} not found.",
            status_code=404,
            retryable=False,
        )

    segments = session.exec(
        select(Segment).where(Segment.video_id == video_id).order_by(Segment.position.asc())
    ).all()

    revised = (
        select(TranscriptRevision.segment_id, func.max(TranscriptRevision.created_at).label("since"))
        .group_by(TranscriptRevision.segment_id)
        .subquery()
    )

    def best_scores(attempt, score):
        query = (
            select(attempt.segment_id, func.max(score))
            .join(Segment, Segment.id == attempt.segment_id)
            .outerjoin(revised, revised.c.segment_id == Segment.id)
            .where(
                Segment.video_id == video_id,
                or_(revised.c.since.is_(None), attempt.created_at >= revised.c.since),
            )
            .group_by(attempt.segment_id)
        )
        return dict(session.exec(query).all())

    dictation_scores = best_scores(DictationAttempt, DictationAttempt.score)
    speech_scores = best_scores(ShadowingAttempt, ShadowingAttempt.overall_score)
    segment_dtos = []
    completed_count = 0
    for seg in segments:
        is_completed = seg.completed_at is not None
        is_revealed = seg.revealed_at is not None
        if is_completed:
            completed_count += 1

        segment_dtos.append(
            SegmentDTO(
                id=seg.id,
                video_id=seg.video_id,
                position=seg.position,
                start_seconds=seg.start_seconds,
                end_seconds=seg.end_seconds,
                text=seg.text,
                timing_quality=seg.timing_quality,
                completed=is_completed,
                revealed=is_revealed,
                shadowing_unlocked=is_completed or is_revealed,
                best_word_match_score=dictation_scores.get(seg.id),
                best_overall_score=speech_scores.get(seg.id),
            )
        )

    media = session.get(LocalVideoMedia, video.id)
    return VideoDetailDTO(
        id=video.id,
        source_key=video.source_key,
        source_type="local" if media and available_media(media.file_relative_path) else "unavailable",
        title=video.title,
        channel=video.channel,
        duration_seconds=video.duration_seconds,
        transcription_source=video.transcription_source,
        segment_count=len(segments),
        completed_count=completed_count,
        last_segment_id=video.last_segment_id,
        created_at=video.created_at,
        segments=segment_dtos,
    )


def mistake_ids(session: Session, video_id: int) -> list[int]:
    """Most recently encountered difficulties, once per sentence in this video."""
    if not session.get(Video, video_id):
        raise AppException(code="VIDEO_NOT_FOUND", message="Video not found.", status_code=404)
    query = text("""
        WITH current_sentences AS (
            SELECT s.id, max(r.created_at) AS revised_at
            FROM segment s LEFT JOIN transcript_revision r ON r.segment_id = s.id
            WHERE s.video_id = :video_id GROUP BY s.id
        ), difficulties AS (
            SELECT p.segment_id, p.created_at FROM practicesession p
            JOIN current_sentences s ON s.id = p.segment_id
            WHERE p.hinted_display_indices_json NOT IN ('[]', '{}')
              AND (s.revised_at IS NULL OR p.created_at >= s.revised_at)
              AND NOT EXISTS (
                  SELECT 1 FROM dictationattempt d JOIN review_evidence e ON e.attempt_id = d.id
                  WHERE d.session_id = p.id AND (e.dismissed OR
                        (NOT d.is_exact AND NOT EXISTS (
                            SELECT 1 FROM review_item i WHERE i.attempt_id = d.id
                        )))
              )
            UNION ALL
            SELECT d.segment_id, d.created_at FROM dictationattempt d
            JOIN current_sentences s ON s.id = d.segment_id
            JOIN review_item i ON i.attempt_id = d.id
            LEFT JOIN review_evidence e ON e.attempt_id = d.id
            WHERE NOT d.is_exact AND (s.revised_at IS NULL OR d.created_at >= s.revised_at)
              AND NOT coalesce(e.dismissed, 0)
            UNION ALL
            SELECT a.segment_id, a.created_at FROM shadowingattempt a
            JOIN current_sentences s ON s.id = a.segment_id JOIN job j ON j.id = a.job_id
            WHERE a.status = 'scored' AND (s.revised_at IS NULL OR a.created_at >= s.revised_at)
              AND (json_array_length(j.result_json, '$.insertions') > 0 OR EXISTS (
                  SELECT 1 FROM json_each(a.alignment_json) token
                  WHERE json_extract(token.value, '$.status') IN ('omitted', 'substituted')
              ))
        )
        SELECT segment_id FROM difficulties GROUP BY segment_id
        ORDER BY max(created_at) DESC, segment_id LIMIT 10
    """)
    return list(session.execute(query, {"video_id": video_id}).scalars())
