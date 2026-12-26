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
    card_id: str | None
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


class ReviewChange(BaseModel):
    segment_id: int
    revision_id: int
    attempt_id: int | None


class Example(BaseModel):
    example: str = Field(max_length=1000)


class CardPair(BaseModel):
    context_segment_id: int


@router.get("/notebook")
def notebook(db: Session = Depends(get_session)):
    db.execute(text("BEGIN"))
    return reviews.notebook(db)


@router.get("/cards/{card_id}/matches", response_model=list[Context])
def matches(card_id: str, db: Session = Depends(get_session)):
    db.execute(text("BEGIN"))
    return reviews.matches(db, card_id)


@router.post("/cards/{card_id}/pair")
def pair_expression(card_id: str, body: CardPair, db: Session = Depends(get_session)):
    db.execute(text("BEGIN IMMEDIATE"))
    reviews.pair_card(db, card_id, body.context_segment_id)
    db.commit()
    return {"ok": True}


@router.patch("/cards/{card_id}")
def update_example(card_id: str, body: Example, db: Session = Depends(get_session)):
    db.execute(text("BEGIN IMMEDIATE"))
    card = reviews.card_by_id(db, card_id)
    card.example = body.example.strip()
    db.add(card)
    db.commit()
    return {"ok": True}


@router.delete("/cards/{card_id}")
def delete_card(card_id: str, db: Session = Depends(get_session)):
    db.execute(text("BEGIN IMMEDIATE"))
    db.delete(reviews.card_by_id(db, card_id))
    db.commit()
    return {"ok": True}


@router.post("/resolve")
def resolve(body: ReviewChange, db: Session = Depends(get_session)):
    db.execute(text("BEGIN IMMEDIATE"))
    reviews.change_review(db, body.segment_id, body.revision_id, body.attempt_id, resolve=True)
    db.commit()
    return {"ok": True}


@router.post("/postpone")
def postpone(body: ReviewChange, db: Session = Depends(get_session)):
    db.execute(text("BEGIN IMMEDIATE"))
    reviews.change_review(db, body.segment_id, body.revision_id, body.attempt_id, resolve=False)
    db.commit()
    return {"ok": True}
