"""Local review prompts and separate counts for assisted, repeated and new contexts."""
from datetime import datetime

from fastapi import APIRouter, Depends
from pydantic import BaseModel, Field
from sqlalchemy import text
from sqlmodel import Session

from backend.app.database import get_session
from backend.app.services import reviews

router = APIRouter(prefix="/reviews", tags=["reviews"])


class Context(BaseModel):
    segment_id: int
    video_id: int
    position: int
    title: str
    available: bool


class Prompt(Context):
    phrase: str
    revision_id: int
    attempt_id: int | None
    assisted: bool
    error_type: str
    due_at: datetime
    due: bool
    transfer: Context | None


class Count(BaseModel):
    attempts: int
    correct: int


class ReviewQueue(BaseModel):
    items: list[Prompt]
    stats: dict[str, Count]


class SavePhrase(BaseModel):
    segment_id: int
    phrase: str | None = Field(default=None, max_length=2000)


class Dismiss(BaseModel):
    attempt_id: int


class Pair(BaseModel):
    segment_id: int
    context_segment_id: int


@router.get("", response_model=ReviewQueue)
def list_reviews(db: Session = Depends(get_session)):
    # Use one SQLite snapshot for the queue, media descriptors and counters.
    db.execute(text("BEGIN"))
    return reviews.queue(db)


@router.post("/save")
def save(body: SavePhrase, db: Session = Depends(get_session)) -> dict[str, bool]:
    db.execute(text("BEGIN IMMEDIATE"))
    reviews.save(db, body.segment_id, body.phrase)
    db.commit()
    return {"ok": True}


@router.post("/dismiss")
def dismiss(body: Dismiss, db: Session = Depends(get_session)) -> dict[str, bool]:
    db.execute(text("BEGIN IMMEDIATE"))
    reviews.dismiss(db, body.attempt_id)
    db.commit()
    return {"ok": True}


@router.post("/pair")
def pair(body: Pair, db: Session = Depends(get_session)) -> dict[str, bool]:
    db.execute(text("BEGIN IMMEDIATE"))
    reviews.pair(db, body.segment_id, body.context_segment_id)
    db.commit()
    return {"ok": True}
