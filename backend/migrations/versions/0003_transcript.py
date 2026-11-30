"""Keep the reference for practice completed before a transcript correction."""
from alembic import op
import sqlalchemy as sa

revision = "0003_transcript"
down_revision = "0002_reviews"


def upgrade():
    bind = op.get_bind()
    if not sa.inspect(bind).has_table("transcript_revision"):
        op.create_table("transcript_revision",
                        sa.Column("id", sa.Integer, primary_key=True),
                        sa.Column("segment_id", sa.Integer, sa.ForeignKey("segment.id", ondelete="CASCADE"), nullable=False),
                        sa.Column("previous_text", sa.String, nullable=False),
                        sa.Column("created_at", sa.DateTime, nullable=False))
        op.create_index("ix_transcript_revision_segment_id", "transcript_revision", ["segment_id"])


def downgrade():
    raise RuntimeError("Restore the backup made before this upgrade.")
