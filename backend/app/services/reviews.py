"""Durable sentence reviews. Mutations run under their caller's BEGIN IMMEDIATE."""
from datetime import datetime, timedelta, timezone

from sqlalchemy import delete, or_, update
from sqlmodel import Session, func, select

from backend.app.errors import AppException
from backend.app.models import (
    DictationAttempt, LocalVideoMedia, PracticeSession, ReviewEvidence, ReviewItem,
    Segment, ShadowingAttempt, TranscriptRevision, Video,
)
from backend.app.services.aligner import AlignmentResult, normalize_text
from backend.app.services.library_queries import available_media

ERROR_DELAY = timedelta(minutes=10)
ASSISTED_DELAY = timedelta(days=1)
INDEPENDENT_DELAYS = tuple(timedelta(days=n) for n in (1, 3, 7, 14))


def now() -> datetime:
    """Clock for scheduling only. Tests can advance it independently of the system clock."""
    return datetime.now(timezone.utc)


def revision_id(db: Session, segment_id: int) -> int:
    return db.exec(select(func.max(TranscriptRevision.id)).where(
        TranscriptRevision.segment_id == segment_id
    )).one() or 0


def retire_reference(db: Session, segment_id: int) -> None:
    db.exec(delete(ReviewItem).where(ReviewItem.segment_id == segment_id))
    db.exec(update(ReviewItem).where(ReviewItem.context_segment_id == segment_id).values(context_segment_id=None))
    checks = select(DictationAttempt.id).where(DictationAttempt.segment_id == segment_id)
    db.exec(update(ReviewEvidence).where(or_(
        ReviewEvidence.source_segment_id == segment_id, ReviewEvidence.attempt_id.in_(checks)
    )).values(superseded=True))


def save(db: Session, segment_id: int, phrase: str | None) -> None:
    segment = db.get(Segment, segment_id)
    if segment is None:
        raise AppException(code="RESOURCE_NOT_FOUND", message="Sentence not found.", status_code=404)
    target = segment.text if phrase is None else phrase.strip()
    if target not in segment.text or not normalize_text(target).display_tokens:
        raise AppException(code="INVALID_PHRASE", message="Select a phrase in this sentence.", status_code=422)
    item = db.get(ReviewItem, segment_id)
    if item is None:
        item = ReviewItem(segment_id=segment_id, revision_id=revision_id(db, segment_id),
                          phrase=target, due_at=now(), error_type="saved")
    elif phrase is not None:
        item.phrase = target
    # Saving a sentence twice never resets its schedule, evidence or context.
    db.add(item)


def dismiss(db: Session, attempt_id: int) -> None:
    attempt = db.get(DictationAttempt, attempt_id)
    if attempt is None:
        raise AppException(code="RESOURCE_NOT_FOUND", message="Attempt not found.", status_code=404)
    if attempt.is_exact:
        raise AppException(code="NOT_A_MISMATCH", message="The sentence already matches.", status_code=422)
    db.exec(update(ReviewEvidence).where(ReviewEvidence.attempt_id == attempt_id).values(dismissed=True))
    # A late dismissal must never discard a newer check or an unrelated saved phrase.
    db.exec(delete(ReviewItem).where(ReviewItem.attempt_id == attempt_id))


def pair(db: Session, segment_id: int, context_id: int) -> None:
    if segment_id == context_id:
        raise AppException(code="SAME_CONTEXT", message="Choose a different sentence.", status_code=422)
    item = db.get(ReviewItem, segment_id)
    context = db.get(Segment, context_id)
    if item is None or context is None:
        raise AppException(code="RESOURCE_NOT_FOUND", message="Review or context not found.", status_code=404)
    item.context_segment_id = context_id
    db.add(item)


def _previous_exposure(db: Session, attempt: DictationAttempt) -> bool:
    """Conservative proxy for exposure. A fresh session cannot erase earlier practice."""
    sid = attempt.segment_id
    return any(db.exec(statement.limit(1)).first() is not None for statement in (
        select(DictationAttempt.id).where(DictationAttempt.segment_id == sid, DictationAttempt.id != attempt.id),
        select(PracticeSession.id).where(PracticeSession.segment_id == sid, or_(
            PracticeSession.answer_revealed, PracticeSession.hinted_display_indices_json.not_in(("[]", "{}")))),
        select(ShadowingAttempt.id).where(ShadowingAttempt.segment_id == sid),
        select(ReviewItem.segment_id).where(ReviewItem.segment_id == sid),
        select(TranscriptRevision.id).where(TranscriptRevision.segment_id == sid),
    ))


def record_check(db: Session, segment: Segment, attempt: DictationAttempt,
                 alignment: AlignmentResult, source_id: int | None) -> int:
    """Called exactly once per new attempt, in the same transaction as dictation."""
    source = db.get(ReviewItem, source_id) if source_id is not None else None
    if source_id is not None and (source is None or source.context_segment_id != segment.id):
        raise AppException(code="CONTEXT_CHANGED", status_code=409,
                           message="The pairing has changed. Choose a context again.")
    if attempt.assisted:
        category = "assisted"
    elif _previous_exposure(db, attempt):
        category = "repeated"
    elif source:
        # A second recording of the same words offers repetition, even if the
        # segment IDs differ. A manual pairing does not itself prove transfer.
        original = db.get(Segment, source_id)
        words = [token.value for token in normalize_text(original.text).canonical_tokens]
        target = [token.value for token in alignment.target_normalized.canonical_tokens]
        category = "first_unseen" if words != target else "repeated"
    else:
        category = "initial"

    version = revision_id(db, segment.id)
    db.add(ReviewEvidence(attempt_id=attempt.id, revision_id=version, category=category,
                          source_segment_id=source_id,
                          source_revision_id=source.revision_id if source else None))
    # A transfer can create a new difficulty on the second sentence. It never
    # advances the independent streak of the source.
    item = db.get(ReviewItem, segment.id)
    if item is None:
        if attempt.is_exact and not attempt.assisted:
            return version
        item = ReviewItem(segment_id=segment.id, revision_id=version, phrase=segment.text,
                          error_type="assisted", due_at=now())
    if not attempt.is_exact:
        item.error_type = next(token.operation for token in alignment.aligned_tokens if token.operation != "match")
        item.independent_streak = 0
        delay = ERROR_DELAY
    elif attempt.assisted:
        item.independent_streak = 0
        delay = ASSISTED_DELAY
    else:
        delay = INDEPENDENT_DELAYS[min(item.independent_streak, len(INDEPENDENT_DELAYS) - 1)]
        item.independent_streak += 1
    item.attempt_id = attempt.id
    item.due_at = now() + delay
    db.add(item)
    return version


def queue(db: Session) -> dict:
    """Return all active prompts in due order, including missing clips for recovery."""
    instant = now()
    rows = db.exec(select(ReviewItem, DictationAttempt.assisted)
                   .outerjoin(DictationAttempt, DictationAttempt.id == ReviewItem.attempt_id)
                   .order_by(ReviewItem.due_at, ReviewItem.segment_id)).all()
    descriptors = {}
    available = {}
    if rows:
        # A subquery keeps even a large review queue within SQLite's parameter limit.
        ids = select(ReviewItem.segment_id).union(select(ReviewItem.context_segment_id))
        segments = db.exec(
            select(Segment.id, Segment.video_id, Segment.position, Video.title, LocalVideoMedia.file_relative_path)
            .join(Video, Video.id == Segment.video_id)
            .outerjoin(LocalVideoMedia, LocalVideoMedia.video_id == Video.id)
            .where(Segment.id.in_(ids))
        )
        for sid, vid, position, title, path in segments:
            if vid not in available:
                available[vid] = available_media(path) is not None
            descriptors[sid] = dict(segment_id=sid, video_id=vid, position=position,
                                    title=title, available=available[vid])
    items = []
    for item, assisted in rows:
        due = item.due_at.replace(tzinfo=timezone.utc)
        items.append(dict(**descriptors[item.segment_id], revision_id=item.revision_id, phrase=item.phrase,
                          error_type=item.error_type, assisted=bool(assisted), attempt_id=item.attempt_id,
                          due_at=due, due=due <= instant, transfer=descriptors.get(item.context_segment_id)))
    categories = ("assisted", "repeated", "first_unseen")
    stats = {category: {"attempts": 0, "correct": 0} for category in categories}
    counts = db.exec(
        select(ReviewEvidence.category, DictationAttempt.is_exact, func.count(ReviewEvidence.attempt_id))
        .join(DictationAttempt, DictationAttempt.id == ReviewEvidence.attempt_id)
        .where(ReviewEvidence.category.in_(categories), ~ReviewEvidence.dismissed, ~ReviewEvidence.superseded)
        .group_by(ReviewEvidence.category, DictationAttempt.is_exact)
    )
    for category, exact, count in counts:
        stats[category]["attempts"] += count
        if exact:
            stats[category]["correct"] += count
    return {"items": items, "stats": stats}
