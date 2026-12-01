"""flashcard snapshots and missing indexes

Revision ID: c9e4f1a2b805
Revises: b7c9d2e1f403
Create Date: 2026-12-01 22:30:00.000000

"""

from collections.abc import Sequence

import sqlalchemy as sa
from alembic import op

# revision identifiers, used by Alembic.
revision: str = "c9e4f1a2b805"
down_revision: str | Sequence[str] | None = "b7c9d2e1f403"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None


def upgrade() -> None:
    # 1. Add snapshot and language scope columns on flashcards
    op.add_column("flashcards", sa.Column("snapshot_word", sa.String(length=200), nullable=True))
    op.add_column(
        "flashcards",
        sa.Column("snapshot_translation", sa.String(length=300), nullable=True),
    )
    op.add_column("flashcards", sa.Column("snapshot_meta", sa.JSON(), nullable=True))
    op.add_column(
        "flashcards",
        sa.Column("origin_language_code", sa.String(length=10), nullable=True),
    )
    op.add_column(
        "flashcards",
        sa.Column("target_language_code", sa.String(length=10), nullable=True),
    )

    op.create_index(
        "ix_flashcards_origin_language_code",
        "flashcards",
        ["origin_language_code"],
        unique=False,
        if_not_exists=True,
    )
    op.create_index(
        "ix_flashcards_target_language_code",
        "flashcards",
        ["target_language_code"],
        unique=False,
        if_not_exists=True,
    )
    op.create_index(
        "ix_flashcards_lang_next_review",
        "flashcards",
        ["origin_language_code", "target_language_code", "next_review"],
        unique=False,
        if_not_exists=True,
    )

    # 2. Backfill snapshot & language codes for existing journey flashcards
    op.execute(
        """
        UPDATE flashcards
        SET
            snapshot_word = COALESCE(
                snapshot_word,
                (SELECT jv.word FROM journey_vocabularies jv WHERE jv.id = flashcards.journey_vocabulary_id)
            ),
            snapshot_translation = COALESCE(
                snapshot_translation,
                (SELECT jv.translation FROM journey_vocabularies jv WHERE jv.id = flashcards.journey_vocabulary_id)
            ),
            origin_language_code = COALESCE(
                origin_language_code,
                (
                    SELECT orig.code
                    FROM journey_vocabularies jv
                    JOIN learning_journeys lj ON lj.id = jv.journey_id
                    JOIN language_pairs lp ON lp.id = lj.language_pair_id
                    JOIN languages orig ON orig.id = lp.origin_language_id
                    WHERE jv.id = flashcards.journey_vocabulary_id
                )
            ),
            target_language_code = COALESCE(
                target_language_code,
                (
                    SELECT tgt.code
                    FROM journey_vocabularies jv
                    JOIN learning_journeys lj ON lj.id = jv.journey_id
                    JOIN language_pairs lp ON lp.id = lj.language_pair_id
                    JOIN languages tgt ON tgt.id = lp.target_language_id
                    WHERE jv.id = flashcards.journey_vocabulary_id
                )
            )
        WHERE journey_vocabulary_id IS NOT NULL
        """
    )

    # 3. Change flashcards.journey_vocabulary_id FK to ON DELETE SET NULL
    bind = op.get_bind()
    if op.get_context().as_sql:
        op.execute(
            "ALTER TABLE flashcards DROP CONSTRAINT IF EXISTS flashcards_journey_vocabulary_id_fkey"
        )
        op.create_foreign_key(
            "fk_flashcards_journey_vocabulary_id",
            "flashcards",
            "journey_vocabularies",
            ["journey_vocabulary_id"],
            ["id"],
            ondelete="SET NULL",
        )
    else:
        inspector = sa.inspect(bind)
        fk_names = [
            fk["name"]
            for fk in inspector.get_foreign_keys("flashcards")
            if fk.get("referred_table") == "journey_vocabularies"
            and fk.get("constrained_columns") == ["journey_vocabulary_id"]
            and fk.get("name")
        ]
        if bind.dialect.name == "sqlite":
            with op.batch_alter_table("flashcards") as batch_op:
                for fk_name in fk_names:
                    batch_op.drop_constraint(fk_name, type_="foreignkey")
                batch_op.create_foreign_key(
                    "fk_flashcards_journey_vocabulary_id",
                    "journey_vocabularies",
                    ["journey_vocabulary_id"],
                    ["id"],
                    ondelete="SET NULL",
                )
        else:
            for fk_name in fk_names:
                op.drop_constraint(fk_name, "flashcards", type_="foreignkey")
            op.create_foreign_key(
                "fk_flashcards_journey_vocabulary_id",
                "flashcards",
                "journey_vocabularies",
                ["journey_vocabulary_id"],
                ["id"],
                ondelete="SET NULL",
            )

    # 4. Add missing FK and composite query indexes
    op.create_index(
        "ix_language_pairs_origin_language_id",
        "language_pairs",
        ["origin_language_id"],
        unique=False,
        if_not_exists=True,
    )
    op.create_index(
        "ix_language_pairs_target_language_id",
        "language_pairs",
        ["target_language_id"],
        unique=False,
        if_not_exists=True,
    )
    op.create_index(
        "ix_stories_language_pair_id",
        "stories",
        ["language_pair_id"],
        unique=False,
        if_not_exists=True,
    )
    op.create_index(
        "ix_stories_category_id",
        "stories",
        ["category_id"],
        unique=False,
        if_not_exists=True,
    )
    op.create_index(
        "ix_stories_created_at",
        "stories",
        ["created_at"],
        unique=False,
        if_not_exists=True,
    )
    op.create_index(
        "ix_stories_pair_pub_journey_level",
        "stories",
        ["language_pair_id", "is_published", "is_journey_story", "cefr_level"],
        unique=False,
        if_not_exists=True,
    )
    op.create_index(
        "ix_words_lang_level_pos",
        "words",
        ["language_id", "normalized_level", "part_of_speech"],
        unique=False,
        if_not_exists=True,
    )
    op.create_index(
        "ix_user_progress_completed_at",
        "user_progress",
        ["completed_at"],
        unique=False,
        if_not_exists=True,
    )
    op.create_index(
        "ix_user_progress_last_accessed_at",
        "user_progress",
        ["last_accessed_at"],
        unique=False,
        if_not_exists=True,
    )
    op.create_index(
        "ix_journeys_pair_status_pinned",
        "learning_journeys",
        ["language_pair_id", "status", "is_pinned"],
        unique=False,
        if_not_exists=True,
    )


def downgrade() -> None:
    op.drop_index("ix_journeys_pair_status_pinned", table_name="learning_journeys", if_exists=True)
    op.drop_index("ix_user_progress_last_accessed_at", table_name="user_progress", if_exists=True)
    op.drop_index("ix_user_progress_completed_at", table_name="user_progress", if_exists=True)
    op.drop_index("ix_words_lang_level_pos", table_name="words", if_exists=True)
    op.drop_index("ix_stories_pair_pub_journey_level", table_name="stories", if_exists=True)
    op.drop_index("ix_stories_created_at", table_name="stories", if_exists=True)
    op.drop_index("ix_stories_category_id", table_name="stories", if_exists=True)
    op.drop_index("ix_stories_language_pair_id", table_name="stories", if_exists=True)
    op.drop_index("ix_language_pairs_target_language_id", table_name="language_pairs", if_exists=True)
    op.drop_index("ix_language_pairs_origin_language_id", table_name="language_pairs", if_exists=True)

    bind = op.get_bind()
    if bind.dialect.name == "sqlite":
        with op.batch_alter_table("flashcards") as batch_op:
            batch_op.drop_constraint("fk_flashcards_journey_vocabulary_id", type_="foreignkey")
            batch_op.create_foreign_key(
                "fk_flashcards_journey_vocabulary_id",
                "journey_vocabularies",
                ["journey_vocabulary_id"],
                ["id"],
                ondelete="CASCADE",
            )
    else:
        op.drop_constraint("fk_flashcards_journey_vocabulary_id", "flashcards", type_="foreignkey")
        op.create_foreign_key(
            "fk_flashcards_journey_vocabulary_id",
            "flashcards",
            "journey_vocabularies",
            ["journey_vocabulary_id"],
            ["id"],
            ondelete="CASCADE",
        )

    op.drop_index("ix_flashcards_lang_next_review", table_name="flashcards", if_exists=True)
    op.drop_index("ix_flashcards_target_language_code", table_name="flashcards", if_exists=True)
    op.drop_index("ix_flashcards_origin_language_code", table_name="flashcards", if_exists=True)
    op.drop_column("flashcards", "target_language_code")
    op.drop_column("flashcards", "origin_language_code")
    op.drop_column("flashcards", "snapshot_meta")
    op.drop_column("flashcards", "snapshot_translation")
    op.drop_column("flashcards", "snapshot_word")
