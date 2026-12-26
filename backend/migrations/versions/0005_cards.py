"""Keep selected expressions and their examples alongside sentence reviews."""
from alembic import op
from backend.app.models import ExpressionCard

revision = "0005_cards"
down_revision = "0004_practice"


def upgrade():
    bind = op.get_bind()
    ExpressionCard.__table__.create(bind, checkfirst=True)
    bind.exec_driver_sql("""
        INSERT INTO expression_card (id, segment_id, phrase, example)
        SELECT lower(hex(randomblob(16))), i.segment_id, i.phrase, ''
        FROM review_item i JOIN segment s ON s.id = i.segment_id
        WHERE i.phrase != s.text AND trim(i.phrase) != ''
          AND NOT EXISTS (SELECT 1 FROM expression_card c
                          WHERE c.segment_id = i.segment_id AND c.phrase = i.phrase)
    """)


def downgrade():
    raise RuntimeError("Restore the pre-upgrade backup to preserve expression cards.")
