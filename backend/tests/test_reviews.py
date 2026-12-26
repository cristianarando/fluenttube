"""Cross-video practice through the public API using temporary, file-backed SQLite."""
from concurrent.futures import ThreadPoolExecutor
from contextlib import closing
from datetime import datetime, timedelta, timezone
from pathlib import Path
import sqlite3

import pytest
from fastapi.testclient import TestClient
from sqlmodel import Session, select

from backend.app import database
from backend.app.main import app
from backend.app.models import (
    DictationAttempt, LocalVideoMedia, ReviewEvidence, ReviewItem, Segment, TranscriptRevision, Video,
)
from backend.app.services import reviews
from backend.app.services.media_files import media_root
from scripts.restore_backup import restore

SOURCE = "We could have caught the bug earlier."
CONTEXT = "I could have explained the trade-off more clearly."


@pytest.fixture
def client():
    api = TestClient(app)
    yield api
    api.close()


@pytest.fixture
def clock(monkeypatch):
    # Cross a month boundary within the first ten minutes.
    frozen = [datetime(2026, 1, 31, 23, 55, tzinfo=timezone.utc)]
    monkeypatch.setattr(reviews, "now", lambda: frozen[0])
    return frozen


def clip(key, sentence=SOURCE, count=1):
    relative = f"local/{key}.mp4"
    path = media_root() / relative
    path.parent.mkdir(parents=True, exist_ok=True)
    path.write_bytes(key.encode())
    with Session(database.engine) as db:
        video = Video(source_key=key, title=key, duration_seconds=count, transcription_source="local_asr")
        db.add(video)
        db.flush()
        db.add(LocalVideoMedia(video_id=video.id, file_relative_path=relative))
        rows = [Segment(video_id=video.id, position=i, start_seconds=i, end_seconds=i + 1,
                        text=sentence, timing_quality="word") for i in range(count)]
        db.add_all(rows)
        db.flush()
        result = video.id, [row.id for row in rows]
        db.commit()
        return result


def post(client, url, **body):
    response = client.post("/api/" + url, json=body)
    response.raise_for_status()
    return response.json()


def session(client, sid):
    result = post(client, f"segments/{sid}/sessions")
    return "sessions/" + result["id"]


def check(client, sid, answer, **kwargs):
    return post(client, session(client, sid) + "/check", input_text=answer, **kwargs)


def queue(client):
    response = client.get("/api/reviews")
    response.raise_for_status()
    return response.json()


def test_due_queue_survives_restart_more_than_ten_newer_errors_and_missing_file(client, clock):
    _, (first,) = clip("first")
    second_video, (second,) = clip("second")
    _, newer = clip("newer", count=11)
    for sid in [first, second]:
        check(client, sid, "We caught the bug.")
    clock[0] += timedelta(minutes=9)
    for sid in newer:
        check(client, sid, "I thought so.")
    database.engine.dispose()
    database.init_db(database.engine)
    assert not any(item["due"] for item in queue(client)["items"])
    clock[0] += timedelta(minutes=1)
    (media_root() / "local/second.mp4").unlink()
    items = queue(client)["items"]
    assert len(items) == 13
    assert [i["segment_id"] for i in items if i["due"]] == [first, second]
    assert items[0]["available"] and not items[1]["available"]
    assert client.get(f"/api/videos/{second_video}").json()["source_type"] == "unavailable"
    library = client.get("/api/videos").json()["items"]
    assert next(v for v in library if v["id"] == second_video)["source_type"] == "unavailable"
    assert items[0]["phrase"] == SOURCE and items[0]["revision_id"] == 0
    assert items[0]["error_type"] == "omission"
    assert items[0]["transfer"] is None


def test_hint_reveal_and_independent_schedule_do_not_double_count_replays(client, clock):
    _, (sid,) = clip("test")
    check(client, sid, "I caught the bug earlier.")
    for action in ("hint", "hint", "reveal"):
        path = session(client, sid)
        post(client, path + "/" + action, display_token_index=0)
        assert post(client, path + "/check", input_text=SOURCE)["assisted"]
        assert datetime.fromisoformat(queue(client)["items"][0]["due_at"]) == clock[0] + timedelta(days=1)
        clock[0] += timedelta(days=1)
    for n, days in enumerate([1, 3, 7, 14, 14]):
        path = session(client, sid) + "/check"
        body = dict(input_text="We could’ve caught the bug earlier", client_request_id=f"repeat-{n}")
        with ThreadPoolExecutor(max_workers=2) as pool:
            a, b = list(pool.map(lambda _: post(client, path, **body), range(2)))
        assert a == b and a["is_exact"] and not a["assisted"]
        item = queue(client)["items"][0]
        assert item["attempt_id"] == a["attempt_id"] and not item["due"]
        assert datetime.fromisoformat(item["due_at"]) == clock[0] + timedelta(days=days)
        clock[0] += timedelta(days=days)
        assert queue(client)["items"][0]["due"]
    assert queue(client)["stats"] == {
        "assisted": {"attempts": 3, "correct": 3}, "repeated": {"attempts": 5, "correct": 5},
        "first_unseen": {"attempts": 0, "correct": 0},
    }


def test_saved_phrase_transfer_and_failed_first_check_remain_distinct_after_restore(client, clock, tmp_path):
    video, (sid,) = clip("system")
    other, (context,) = clip("interview", CONTEXT)
    assert client.post("/api/reviews/save", json={"segment_id": sid, "phrase": "unrelated"}).status_code == 422
    post(client, "reviews/save", segment_id=sid, phrase="could have")
    assert queue(client)["items"][0]["due"]
    check(client, sid, SOURCE)
    assert client.post("/api/reviews/pair", json={"segment_id": sid, "context_segment_id": sid}).status_code == 422
    post(client, "reviews/pair", segment_id=sid, context_segment_id=context)
    post(client, "reviews/save", segment_id=sid)
    item = queue(client)["items"][0]
    assert item["phrase"] == "could have" and not item["due"]
    assert item["transfer"] == dict(segment_id=context, video_id=other, position=0, title="interview", available=True)
    path = session(client, context) + "/check"
    body = dict(input_text="I could explain the compromise.", client_request_id="transfer")
    failure = post(client, path, review_segment_id=sid, **body)
    assert not failure["is_exact"]
    assert failure == post(client, path, review_segment_id=sid, **body)
    assert client.post("/api/" + path, json=body).status_code == 409
    assert queue(client)["stats"] == {
        "assisted": {"attempts": 0, "correct": 0}, "repeated": {"attempts": 1, "correct": 1},
        "first_unseen": {"attempts": 1, "correct": 0},
    }
    assert check(client, context, CONTEXT, review_segment_id=sid)["is_exact"]
    assert queue(client)["stats"]["first_unseen"] == {"attempts": 1, "correct": 0}
    assert queue(client)["stats"]["repeated"] == {"attempts": 2, "correct": 2}
    assert next(i for i in queue(client)["items"] if i["segment_id"] == sid) == item

    backup = client.post("/api/backup", json={"drafts": None, "preferences": None})
    backup.raise_for_status()
    archive = tmp_path / "reviews.zip"
    archive.write_bytes(backup.content)
    restored = tmp_path / "fresh"
    restore(archive, restored)
    engine = database.get_engine(f"sqlite:///{restored / 'library.db'}")
    try:
        database.init_db(engine)
        with Session(engine) as db:
            assert db.get(ReviewItem, sid).context_segment_id == context
            assert db.get(ReviewEvidence, failure["attempt_id"]).category == "first_unseen"
            assert reviews.queue(db)["stats"] == queue(client)["stats"]
        assert (restored / "media/local/system.mp4").read_bytes() == b"system"
        assert (restored / "media/local/interview.mp4").read_bytes() == b"interview"
    finally:
        engine.dispose()

    client.delete(f"/api/videos/{other}").raise_for_status()
    remaining = queue(client)["items"]
    assert len(remaining) == 1 and remaining[0]["transfer"] is None
    client.delete(f"/api/videos/{video}").raise_for_status()
    assert queue(client)["items"] == []


def test_previous_exposure_cannot_become_unseen_after_new_session(client, clock):
    _, (sid,) = clip("one")
    _, (context,) = clip("two", CONTEXT)
    post(client, "reviews/save", segment_id=sid)
    post(client, session(client, context) + "/hint", display_token_index=0)
    post(client, "reviews/pair", segment_id=sid, context_segment_id=context)
    check(client, context, CONTEXT, review_segment_id=sid)
    assert queue(client)["stats"]["repeated"] == {"attempts": 1, "correct": 1}
    assert queue(client)["stats"]["first_unseen"]["attempts"] == 0


def test_new_recording_of_identical_words_is_still_repetition(client):
    _, (sid,) = clip("one")
    _, (context,) = clip("another", "We could’ve caught the bug earlier!")
    post(client, "reviews/save", segment_id=sid)
    post(client, "reviews/pair", segment_id=sid, context_segment_id=context)
    check(client, context, SOURCE, review_segment_id=sid)
    assert queue(client)["stats"]["repeated"] == {"attempts": 1, "correct": 1}
    assert queue(client)["stats"]["first_unseen"]["attempts"] == 0


def test_removing_source_preserves_other_clips_attempt_and_dismissal(client):
    video, (sid,) = clip("removed")
    other, (context,) = clip("kept", CONTEXT)
    post(client, "reviews/save", segment_id=sid)
    post(client, "reviews/pair", segment_id=sid, context_segment_id=context)
    failed = check(client, context, "incorrect", review_segment_id=sid)
    client.delete(f"/api/videos/{video}").raise_for_status()
    assert queue(client)["stats"]["first_unseen"]["attempts"] == 0
    assert queue(client)["items"][0]["segment_id"] == context
    post(client, "reviews/dismiss", attempt_id=failed["attempt_id"])
    assert client.get(f"/api/videos/{other}/mistakes").json()["segment_ids"] == []
    with Session(database.engine) as db:
        evidence = db.get(ReviewEvidence, failed["attempt_id"])
        assert evidence.dismissed and evidence.superseded and evidence.source_segment_id is None
        assert db.get(DictationAttempt, failed["attempt_id"]).input_text == "incorrect"


def test_not_a_mistake_is_idempotent_and_preserves_strict_dictation_history(client, clock):
    video, (sid,) = clip("standup")
    alternative = "We might have spotted the issue sooner."
    result = check(client, sid, alternative)
    assert not result["is_exact"]
    for _ in range(2):
        post(client, "reviews/dismiss", attempt_id=result["attempt_id"])
    assert queue(client)["items"] == []
    assert client.get(f"/api/videos/{video}/mistakes").json()["segment_ids"] == []
    other = check(client, sid, "bug")
    post(client, "reviews/dismiss", attempt_id=result["attempt_id"])
    assert queue(client)["items"][0]["attempt_id"] == other["attempt_id"]
    with Session(database.engine) as db:
        old = db.get(DictationAttempt, result["attempt_id"])
        assert not old.is_exact and old.input_text == alternative
        assert db.get(ReviewEvidence, old.id).dismissed


@pytest.mark.parametrize("change_source", [True, False])
def test_correction_retires_pair_and_stale_stats_without_rewriting_history(client, clock, change_source):
    _, (sid,) = clip("bug")
    _, (context,) = clip("tradeoff", CONTEXT)
    check(client, sid, "the")
    post(client, "reviews/pair", segment_id=sid, context_segment_id=context)
    failed = check(client, context, "bug", review_segment_id=sid)
    original, edited = (SOURCE, sid) if change_source else (CONTEXT, context)
    client.patch(f"/api/segments/{edited}/transcript", json={
        "previous_text": original, "text": "We found a bug.",
    }).raise_for_status()
    items = queue(client)["items"]
    assert len(items) == 1 and items[0]["segment_id"] != edited and items[0]["transfer"] is None
    assert queue(client)["stats"]["first_unseen"]["attempts"] == 0
    path = session(client, context)
    response = client.post("/api/" + path + "/check", json={"input_text": "late", "review_segment_id": sid})
    assert response.status_code == 409 and response.json()["error"]["code"] == "CONTEXT_CHANGED"
    assert not client.get("/api/" + path).json()["last_result"]
    new = check(client, edited, "found")
    with Session(database.engine) as db:
        original_check = db.get(ReviewEvidence, failed["attempt_id"])
        assert original_check.superseded and original_check.revision_id == 0 and original_check.source_revision_id == 0
        revision = db.exec(select(TranscriptRevision)).one()
        assert revision.previous_text == original
        assert new["revision_id"] == revision.id and failed["revision_id"] == 0
        assert db.get(ReviewEvidence, new["attempt_id"]).revision_id == revision.id
        assert db.get(ReviewItem, edited).revision_id == revision.id
        assert len(db.exec(select(DictationAttempt)).all()) == 3


def test_migration_of_populated_0003_and_second_startup(client, clock):
    _, (sid, corrected, resolved) = clip("preupgrade", count=3)
    attempt = check(client, sid, "Failure")
    check(client, corrected, "Before edit")
    client.patch(f"/api/segments/{corrected}/transcript", json={
        "previous_text": SOURCE, "text": CONTEXT,
    }).raise_for_status()
    check(client, resolved, "Failure")
    check(client, resolved, SOURCE)
    engine = database.engine
    # 0004 only adds these two tables. Remove them on this disposable copy to
    # reproduce the preceding schema without copying or opening a user library.
    with engine.begin() as connection:
        connection.exec_driver_sql("DROP TABLE review_item")
        connection.exec_driver_sql("DROP TABLE review_evidence")
        connection.exec_driver_sql("UPDATE alembic_version SET version_num = '0003_transcript'")
    database.init_db(engine)
    database.init_db(engine)
    backups = list(Path(engine.url.database).parent.glob("*.bak"))
    assert len(backups) == 1
    with closing(sqlite3.connect(backups[0])) as backup:
        assert backup.execute("SELECT version_num FROM alembic_version").fetchone()[0] == "0003_transcript"
        assert backup.execute("SELECT count(*) FROM dictationattempt").fetchone()[0] == 4
    items = queue(client)["items"]
    assert len(items) == 1 and items[0]["attempt_id"] == attempt["attempt_id"]
    with Session(engine) as db:
        assert len(db.exec(select(ReviewEvidence)).all()) == 4
        assert len(db.exec(select(DictationAttempt)).all()) == 4
        assert db.exec(select(ReviewEvidence).where(ReviewEvidence.superseded)).one().revision_id == 0
        assert not any(stat["attempts"] for stat in queue(client)["stats"].values())


def test_replay_uses_stored_tokens_even_after_contraction_rules_change(client, monkeypatch):
    from backend.app.services import aligner

    _, (sid,) = clip("history")
    path = session(client, sid) + "/check"
    body = dict(input_text="We could’ve caught the bug earlier.", client_request_id="earlier")
    with monkeypatch.context() as legacy:
        legacy.delitem(aligner.CONTRACTIONS, "could've")
        legacy.setattr(aligner, "RULES_VERSION", 1)
        original = post(client, path, **body)
    assert not original["is_exact"] and original["rules_version"] == "normalization-v1"
    fresh = post(client, path, input_text=body["input_text"])
    assert fresh["is_exact"] and fresh["rules_version"] == "normalization-v2"
    # Session-level cache now holds the new result, so this must read the
    # previous attempt's own token sequence.
    replay = post(client, path, **body)
    assert replay["alignment"] == original["alignment"]
    assert replay["score"] == original["score"]
    assert replay["rules_version"] == "normalization-v1"


def notebook(client):
    response = client.get("/api/reviews/notebook")
    response.raise_for_status()
    return response.json()


def test_cards_survive_restart_and_find_only_other_playable_clips_without_transcripts(client, clock):
    source_video, (sid, _) = clip("original", count=2)
    _, (other,) = clip("another", "I could’ve finished.")
    _, (wrong,) = clip("unrelated", "I could haven.")
    clip("missing", CONTEXT)
    (media_root() / "local/missing.mp4").unlink()
    for phrase in ["could have", "the bug", "could have"]:
        post(client, "reviews/save", segment_id=sid, phrase=phrase)
    cards = notebook(client)["cards"]
    assert [c["phrase"] for c in cards] == ["could have", "the bug"]
    path = "/api/reviews/cards/" + cards[0]["id"]
    client.patch(path, json={"example": "We could have waited."}).raise_for_status()
    database.engine.dispose()
    database.init_db(database.engine)
    assert [c["example"] for c in notebook(client)["cards"]] == ["We could have waited.", ""]
    matches = client.get(path + "/matches").json()
    assert [r["segment_id"] for r in matches] == [other]
    assert set(matches[0]) == {"position", "video_id", "segment_id", "title", "available"}
    assert client.post(path + "/pair", json={"context_segment_id": wrong}).status_code == 409
    client.post(path + "/pair", json={"context_segment_id": other}).raise_for_status()
    assert queue(client)["items"][0]["transfer"] == matches[0]
    assert queue(client)["items"][0]["card_id"] == cards[0]["id"]
    post(client, "reviews/save", segment_id=sid, phrase="the bug")
    assert queue(client)["items"][0]["transfer"] is None
    assert queue(client)["items"][0]["card_id"] == cards[1]["id"]
    client.delete(path).raise_for_status()
    assert len(notebook(client)["cards"]) == 1
    client.delete(f"/api/videos/{source_video}").raise_for_status()
    assert not notebook(client)["cards"]


def test_notebook_groups_current_errors_resolves_only_the_expected_attempt_and_preserves_counts(client, clock):
    vid, (sid,) = clip("one")
    _, (other,) = clip("two", CONTEXT)
    check(client, sid, SOURCE.replace("have ", ""))
    check(client, other, CONTEXT.replace("have ", ""))
    errors = notebook(client)["mistakes"]
    assert [(e["word"], e["operation"]) for e in errors] == [("have", "omission")] * 2
    change = {k: errors[0][k] for k in ("segment_id", "revision_id", "attempt_id")}
    check(client, sid, "We could caught the bug earlier.")
    assert client.post("/api/reviews/resolve", json=change).status_code == 409
    counts = queue(client)["stats"]
    change["attempt_id"] = notebook(client)["mistakes"][0]["attempt_id"]
    post(client, "reviews/save", segment_id=sid, phrase="could have")
    post(client, "reviews/resolve", **change)
    assert queue(client)["stats"] == counts
    assert notebook(client)["mistakes"] == errors[1:]
    assert len(notebook(client)["cards"]) == 1
    assert client.get(f"/api/videos/{vid}/mistakes").json()["segment_ids"] == []
    post(client, "reviews/dismiss", attempt_id=errors[1]["attempt_id"])
    assert not notebook(client)["mistakes"]
    client.patch(f"/api/segments/{sid}/transcript", json={
        "previous_text": SOURCE, "text": CONTEXT,
    }).raise_for_status()
    assert not notebook(client)["cards"]


def test_postpone_is_idempotent_does_not_change_evidence_and_rejects_stale_reviews(client, clock):
    _, (sid,) = clip("delay")
    post(client, "reviews/save", segment_id=sid)
    original = queue(client)
    body = {"segment_id": sid, "attempt_id": None, "revision_id": 0}
    post(client, "reviews/postpone", **body)
    clock[0] += timedelta(hours=23)
    post(client, "reviews/postpone", **body)
    assert not queue(client)["items"][0]["due"]
    clock[0] += timedelta(hours=1)
    assert queue(client)["items"][0]["due"]
    assert queue(client)["stats"] == original["stats"]
    check(client, sid, "We caught it.")
    assert client.post("/api/reviews/postpone", json=body).status_code == 409


def test_migrate_existing_selected_phrase_once(client, clock):
    _, (sid,) = clip("prior")
    post(client, "reviews/save", segment_id=sid, phrase="could have")
    original = queue(client)
    with database.engine.begin() as db:
        db.exec_driver_sql("DROP TABLE expression_card")
        db.exec_driver_sql("UPDATE alembic_version SET version_num='0004_practice'")
    database.init_db(database.engine)
    migrated = queue(client)
    cards = notebook(client)["cards"]
    assert [card["phrase"] for card in cards] == ["could have"]
    # Revision 0004 had only the phrase. Its first card ID is assigned on upgrade.
    original["items"][0]["card_id"] = cards[0]["id"]
    assert migrated == original
    database.init_db(database.engine)
    assert queue(client) == migrated
    assert notebook(client)["cards"] == cards
