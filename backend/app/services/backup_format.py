"""Shared, dependency-free checks for the portable library format."""
import json
from pathlib import PureWindowsPath
import re
import sqlite3

FORMAT = b"fluenttube-backup-1"
BROWSER_FORMAT = "fluenttube-browser-1"


def _object(value, fields):
    if not isinstance(value, dict) or set(value) - fields:
        raise ValueError("Unexpected browser progress fields.")
    return value


def _valid_id(value):
    # JavaScript cannot reliably represent larger integers.
    return type(value) is int and 0 < value <= 2**53 - 1


def validate_browser(data):
    """Only the two persisted stores belong in a portable profile."""
    _object(data, {"format", "drafts", "preferences"})
    if data.get("format") != BROWSER_FORMAT or not {"drafts", "preferences"} <= data.keys():
        raise ValueError("Unrecognised browser progress format.")
    drafts, preferences = data["drafts"], data["preferences"]
    if drafts is not None:
        if not isinstance(drafts, str) or len(drafts) > 8_000_000:
            raise ValueError("Invalid draft data.")
        stored = _object(json.loads(drafts), {"state", "version"})
        state = _object(stored.get("state"), {"drafts", "retryingSegmentId", "resumeView"})
        values = state.get("drafts")
        if (not isinstance(values, dict) or any(
                not re.fullmatch("[1-9][0-9]{0,15}", key) or not _valid_id(int(key))
                or not isinstance(text, str) for key, text in values.items())
                or type(stored.get("version", 0)) is not int or stored.get("version", 0) != 0
                or (state.get("retryingSegmentId") is not None and not _valid_id(state["retryingSegmentId"]))):
            raise ValueError("Invalid study drafts.")
        if state.get("resumeView") is not None:
            view = _object(state["resumeView"], {"source", "step", "segmentId"})
            if (not isinstance(view.get("source"), str) or view.get("step") not in ("listen", "dictate", "shadow")
                    or (view.get("segmentId") is not None and not _valid_id(view["segmentId"]))):
                raise ValueError("Invalid study position.")
    if preferences is not None:
        if not isinstance(preferences, str) or len(preferences) > 100_000:
            raise ValueError("Invalid preferences.")
        prefs = _object(json.loads(preferences), {"playbackSpeed", "autoLoop", "autoAdvance", "explanationLanguage"})
        if (type(prefs.get("playbackSpeed", 1)) not in (float, int)
                or prefs.get("playbackSpeed", 1) not in (.5, .75, 1, 1.25, 1.5)
                or not isinstance(prefs.get("autoLoop", False), bool)
                or not isinstance(prefs.get("autoAdvance", False), bool)
                or not isinstance(prefs.get("explanationLanguage", "en"), str)):
            raise ValueError("Invalid browser preferences.")


def snapshot_sources(db: sqlite3.Connection) -> set[str]:
    """Check a snapshot, never a live library. The first ZIP used revision 0003."""
    db.execute("PRAGMA trusted_schema=OFF")
    if db.execute("PRAGMA integrity_check").fetchall() != [("ok",)] or db.execute("PRAGMA foreign_key_check").fetchone():
        raise ValueError("Database integrity check failed.")
    versions = db.execute("SELECT version_num FROM alembic_version").fetchall()
    if versions not in ([("0003_transcript",)], [("0004_practice",)], [("0005_cards",)]):
        raise ValueError("Unsupported database revision. Use the matching version of FluentTube.")
    required = {"video", "segment", "local_video_media", "transcript_revision", "job", "practicesession",
                "dictationattempt", "shadowingattempt", "tutorcache", "vocabularycache", "dictionary_cache",
                "reference_analysis_cache", "phonetics_challenge", "phonetics_review"}
    if versions != [("0003_transcript",)]:
        required.update(("review_item", "review_evidence"))
    if versions == [("0005_cards",)]:
        required.add("expression_card")
    tables = {row[0] for row in db.execute("SELECT name FROM sqlite_schema WHERE type='table'")}
    if not required <= tables:
        raise ValueError("The database is missing required tables.")
    if db.execute("SELECT 1 FROM job WHERE status IN ('queued', 'running') LIMIT 1").fetchone():
        raise ValueError("A backup cannot contain active jobs.")
    sources = {row[0] for row in db.execute("SELECT file_relative_path FROM local_video_media")}
    for (raw,) in db.execute("SELECT payload_json FROM job WHERE kind='local_ingest' AND status='failed'"):
        payload = json.loads(raw)
        if not isinstance(payload, dict) or not isinstance(payload.get("file_relative_path"), str):
            raise ValueError("Invalid saved import.")
        sources.add(payload["file_relative_path"])
    for name in sources:
        if (not isinstance(name, str) or not re.fullmatch(r"local/[A-Za-z0-9_-]+\.(?:mp4|webm)", name)
                or PureWindowsPath(name).is_reserved()):
            raise ValueError("Invalid source path in database.")
    if len({name.rsplit(".", 1)[0].casefold() for name in sources}) != len(sources):
        raise ValueError("Multiple sources share the same file names.")
    return sources
