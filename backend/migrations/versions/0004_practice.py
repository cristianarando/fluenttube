"""Attach reference versions and bring unresolved dictations into the review queue."""
from alembic import op
from backend.app.models import ReviewEvidence, ReviewItem

revision = "0004_practice"
down_revision = "0003_transcript"


def upgrade():
    bind = op.get_bind()
    # The original adoption migration creates the current metadata on a fresh install.
    ReviewEvidence.__table__.create(bind, checkfirst=True)
    ReviewItem.__table__.create(bind, checkfirst=True)

    # Never infer exposure or transfer results from sessions recorded before this feature.
    bind.exec_driver_sql("""
        INSERT INTO review_evidence
            (attempt_id, revision_id, category, dismissed, superseded)
        SELECT d.id,
               coalesce((SELECT max(r.id) FROM transcript_revision r
                         WHERE r.segment_id = d.segment_id AND r.created_at <= d.created_at), 0),
               'historical', 0,
               EXISTS(SELECT 1 FROM transcript_revision r
                      WHERE r.segment_id = d.segment_id AND r.created_at > d.created_at)
        FROM dictationattempt d
        WHERE NOT EXISTS(SELECT 1 FROM review_evidence e WHERE e.attempt_id = d.id)
    """)
    bind.exec_driver_sql("""
        WITH ranked AS (
            SELECT d.*, e.revision_id,
                   row_number() OVER (PARTITION BY d.segment_id ORDER BY d.created_at DESC, d.id DESC) AS n
            FROM dictationattempt d JOIN review_evidence e ON e.attempt_id = d.id
            WHERE e.category = 'historical' AND NOT e.superseded
        )
        INSERT INTO review_item
            (segment_id, revision_id, phrase, error_type, attempt_id, independent_streak, due_at)
        SELECT s.id, d.revision_id, s.text, CASE WHEN d.is_exact THEN 'assisted' ELSE 'mismatch' END,
               d.id, 0, datetime(d.created_at, CASE WHEN d.is_exact THEN '+1 day' ELSE '+10 minutes' END)
        FROM ranked d JOIN segment s ON s.id = d.segment_id
        WHERE d.n = 1 AND (NOT d.is_exact OR d.assisted)
          AND NOT EXISTS(SELECT 1 FROM review_item i WHERE i.segment_id = d.segment_id)
    """)


def downgrade():
    raise RuntimeError("Restore the pre-upgrade backup to preserve practice history.")
