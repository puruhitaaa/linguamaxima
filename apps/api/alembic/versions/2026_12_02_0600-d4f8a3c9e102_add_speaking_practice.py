"""add_speaking_practice

Revision ID: d4f8a3c9e102
Revises: c9e4f1a2b805
Create Date: 2026-12-02 06:00:00.000000

"""

from collections.abc import Sequence

import sqlalchemy as sa
from alembic import op

# revision identifiers, used by Alembic.
revision: str = "d4f8a3c9e102"
down_revision: str | Sequence[str] | None = "c9e4f1a2b805"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None


def upgrade() -> None:
    op.create_table(
        "speaking_prompts",
        sa.Column("id", sa.Integer(), nullable=False),
        sa.Column("language_pair_id", sa.Integer(), nullable=True),
        sa.Column(
            "cefr_level",
            sa.Enum("A1", "A2", "B1", "B2", "C1", "C2", name="cefrlevel", native_enum=False),
            nullable=False,
        ),
        sa.Column(
            "source_type",
            sa.Enum(
                "topic",
                "story",
                "journey_step",
                "flashcards",
                "words",
                name="speakingsourcetype",
                native_enum=False,
            ),
            nullable=False,
            server_default="topic",
        ),
        sa.Column("source_key", sa.String(length=255), nullable=False),
        sa.Column("story_id", sa.Integer(), nullable=True),
        sa.Column("journey_step_id", sa.Integer(), nullable=True),
        sa.Column("category_slug", sa.String(length=100), nullable=True),
        sa.Column("title", sa.String(length=300), nullable=False),
        sa.Column("title_translated", sa.String(length=300), nullable=True),
        sa.Column("scenario_prompt", sa.Text(), nullable=False),
        sa.Column("scenario_prompt_translated", sa.Text(), nullable=True),
        sa.Column("guiding_questions_json", sa.JSON(), nullable=True),
        sa.Column("word_bank_json", sa.JSON(), nullable=False),
        sa.Column("target_duration_seconds", sa.Integer(), nullable=False, server_default="60"),
        sa.Column("ai_model", sa.String(length=100), nullable=True),
        sa.Column("ai_provider", sa.String(length=50), nullable=True),
        sa.Column("created_at", sa.DateTime(timezone=True), nullable=True),
        sa.ForeignKeyConstraint(["language_pair_id"], ["language_pairs.id"], ondelete="SET NULL"),
        sa.ForeignKeyConstraint(["story_id"], ["stories.id"], ondelete="CASCADE"),
        sa.ForeignKeyConstraint(["journey_step_id"], ["journey_steps.id"], ondelete="CASCADE"),
        sa.PrimaryKeyConstraint("id"),
    )
    op.create_index(op.f("ix_speaking_prompts_language_pair_id"), "speaking_prompts", ["language_pair_id"], unique=False)
    op.create_index(op.f("ix_speaking_prompts_cefr_level"), "speaking_prompts", ["cefr_level"], unique=False)
    op.create_index(op.f("ix_speaking_prompts_source_type"), "speaking_prompts", ["source_type"], unique=False)
    op.create_index(op.f("ix_speaking_prompts_source_key"), "speaking_prompts", ["source_key"], unique=False)
    op.create_index(op.f("ix_speaking_prompts_story_id"), "speaking_prompts", ["story_id"], unique=False)
    op.create_index(op.f("ix_speaking_prompts_journey_step_id"), "speaking_prompts", ["journey_step_id"], unique=False)
    op.create_index(op.f("ix_speaking_prompts_created_at"), "speaking_prompts", ["created_at"], unique=False)
    op.create_index(
        "ix_speaking_prompts_pair_source",
        "speaking_prompts",
        ["language_pair_id", "source_type", "source_key"],
        unique=False,
    )

    op.create_table(
        "speaking_attempts",
        sa.Column("id", sa.Integer(), nullable=False),
        sa.Column("prompt_id", sa.Integer(), nullable=False),
        sa.Column("language_pair_id", sa.Integer(), nullable=True),
        sa.Column(
            "cefr_level",
            sa.Enum("A1", "A2", "B1", "B2", "C1", "C2", name="cefrlevel", native_enum=False),
            nullable=False,
        ),
        sa.Column("transcript", sa.Text(), nullable=False),
        sa.Column("duration_seconds", sa.Float(), nullable=False, server_default="0"),
        sa.Column("word_count", sa.Integer(), nullable=False, server_default="0"),
        sa.Column("words_per_minute", sa.Float(), nullable=False, server_default="0"),
        sa.Column("pause_count", sa.Integer(), nullable=False, server_default="0"),
        sa.Column("overall_score", sa.Integer(), nullable=False),
        sa.Column("rubric_scores_json", sa.JSON(), nullable=False),
        sa.Column("performed_cefr", sa.String(length=20), nullable=False),
        sa.Column("vocab_used_json", sa.JSON(), nullable=True),
        sa.Column("vocab_missed_json", sa.JSON(), nullable=True),
        sa.Column("error_tags_json", sa.JSON(), nullable=True),
        sa.Column("feedback_json", sa.JSON(), nullable=False),
        sa.Column("stt_provider", sa.String(length=50), nullable=True),
        sa.Column("ai_model", sa.String(length=100), nullable=True),
        sa.Column("ai_provider", sa.String(length=50), nullable=True),
        sa.Column("flashcards_boosted", sa.Boolean(), nullable=False, server_default=sa.false()),
        sa.Column("created_at", sa.DateTime(timezone=True), nullable=True),
        sa.ForeignKeyConstraint(["prompt_id"], ["speaking_prompts.id"], ondelete="CASCADE"),
        sa.ForeignKeyConstraint(["language_pair_id"], ["language_pairs.id"], ondelete="SET NULL"),
        sa.PrimaryKeyConstraint("id"),
    )
    op.create_index(op.f("ix_speaking_attempts_prompt_id"), "speaking_attempts", ["prompt_id"], unique=False)
    op.create_index(op.f("ix_speaking_attempts_language_pair_id"), "speaking_attempts", ["language_pair_id"], unique=False)
    op.create_index(op.f("ix_speaking_attempts_cefr_level"), "speaking_attempts", ["cefr_level"], unique=False)
    op.create_index(op.f("ix_speaking_attempts_created_at"), "speaking_attempts", ["created_at"], unique=False)
    op.create_index(
        "ix_speaking_attempts_pair_created",
        "speaking_attempts",
        ["language_pair_id", "created_at"],
        unique=False,
    )
    op.create_index(
        "ix_speaking_attempts_pair_level_created",
        "speaking_attempts",
        ["language_pair_id", "cefr_level", "created_at"],
        unique=False,
    )


def downgrade() -> None:
    op.drop_index("ix_speaking_attempts_pair_level_created", table_name="speaking_attempts")
    op.drop_index("ix_speaking_attempts_pair_created", table_name="speaking_attempts")
    op.drop_index(op.f("ix_speaking_attempts_created_at"), table_name="speaking_attempts")
    op.drop_index(op.f("ix_speaking_attempts_cefr_level"), table_name="speaking_attempts")
    op.drop_index(op.f("ix_speaking_attempts_language_pair_id"), table_name="speaking_attempts")
    op.drop_index(op.f("ix_speaking_attempts_prompt_id"), table_name="speaking_attempts")
    op.drop_table("speaking_attempts")

    op.drop_index("ix_speaking_prompts_pair_source", table_name="speaking_prompts")
    op.drop_index(op.f("ix_speaking_prompts_created_at"), table_name="speaking_prompts")
    op.drop_index(op.f("ix_speaking_prompts_journey_step_id"), table_name="speaking_prompts")
    op.drop_index(op.f("ix_speaking_prompts_story_id"), table_name="speaking_prompts")
    op.drop_index(op.f("ix_speaking_prompts_source_key"), table_name="speaking_prompts")
    op.drop_index(op.f("ix_speaking_prompts_source_type"), table_name="speaking_prompts")
    op.drop_index(op.f("ix_speaking_prompts_cefr_level"), table_name="speaking_prompts")
    op.drop_index(op.f("ix_speaking_prompts_language_pair_id"), table_name="speaking_prompts")
    op.drop_table("speaking_prompts")
