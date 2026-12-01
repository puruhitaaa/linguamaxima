import enum
from datetime import UTC, datetime

from sqlalchemy import (
    JSON,
    Boolean,
    Column,
    DateTime,
    Enum,
    Float,
    ForeignKey,
    Index,
    Integer,
    String,
    Text,
    UniqueConstraint,
)
from sqlalchemy.orm import relationship

from app.core.database import Base


def utcnow():
    return datetime.now(UTC)

class CEFRLevel(enum.StrEnum):
    A1 = "A1"
    A2 = "A2"
    B1 = "B1"
    B2 = "B2"
    C1 = "C1"
    C2 = "C2"

class ProficiencyFramework(enum.StrEnum):
    CEFR = "cefr"
    JLPT = "jlpt"
    HSK = "hsk"
    BIPA = "bipa"
    TORFL = "torfl"
    FREQUENCY = "frequency"

class JourneyStatus(enum.StrEnum):
    NOT_STARTED = "not_started"
    IN_PROGRESS = "in_progress"
    COMPLETED = "completed"
    PAUSED = "paused"

class JourneyStepType(enum.StrEnum):
    VOCAB_PACK = "vocab_pack"
    STORY_LESSON = "story_lesson"
    SPEAKING_PRACTICE = "speaking_practice"
    CHECKPOINT = "checkpoint"


class SpeakingSourceType(enum.StrEnum):
    TOPIC = "topic"
    STORY = "story"
    JOURNEY_STEP = "journey_step"
    FLASHCARDS = "flashcards"
    WORDS = "words"

class Language(Base):
    __tablename__ = "languages"

    id = Column(Integer, primary_key=True)
    code = Column(String(10), unique=True, nullable=False, index=True)
    name = Column(String(100), nullable=False)
    native_name = Column(String(100), nullable=True)
    proficiency_framework = Column(
        Enum(ProficiencyFramework, values_callable=lambda x: [e.value for e in x], native_enum=False),
        default=ProficiencyFramework.CEFR,
        nullable=False,
    )
    created_at = Column(DateTime(timezone=True), default=utcnow)

class LanguagePair(Base):
    __tablename__ = "language_pairs"

    id = Column(Integer, primary_key=True)
    origin_language_id = Column(Integer, ForeignKey("languages.id", ondelete="CASCADE"), nullable=False, index=True)
    target_language_id = Column(Integer, ForeignKey("languages.id", ondelete="CASCADE"), nullable=False, index=True)
    is_active = Column(Boolean, default=True, nullable=False)

    __table_args__ = (
        UniqueConstraint("origin_language_id", "target_language_id", name="uq_origin_target_pair"),
    )

    origin_language = relationship("Language", foreign_keys=[origin_language_id], lazy="joined")
    target_language = relationship("Language", foreign_keys=[target_language_id], lazy="joined")

class Category(Base):
    __tablename__ = "categories"

    id = Column(Integer, primary_key=True)
    name = Column(String(100), nullable=False)
    slug = Column(String(100), unique=True, nullable=False, index=True)
    icon = Column(String(50), nullable=True)

class Story(Base):
    __tablename__ = "stories"
    __table_args__ = (
        Index("ix_stories_pair_pub_journey_level", "language_pair_id", "is_published", "is_journey_story", "cefr_level"),
        Index("ix_stories_created_at", "created_at"),
    )

    id = Column(Integer, primary_key=True)
    language_pair_id = Column(Integer, ForeignKey("language_pairs.id", ondelete="SET NULL"), nullable=True, index=True)
    category_id = Column(Integer, ForeignKey("categories.id", ondelete="SET NULL"), nullable=True, index=True)
    cefr_level = Column(Enum(CEFRLevel, native_enum=False), nullable=False, index=True)
    title = Column(String(500), nullable=False)
    title_translated = Column(String(500), nullable=True)
    content = Column(Text, nullable=False)
    content_translated = Column(Text, nullable=True)
    summary = Column(Text, nullable=True)
    image_url = Column(String(500), nullable=True)
    audio_url = Column(String(500), nullable=True)
    estimated_reading_minutes = Column(Integer, default=3)
    word_count = Column(Integer, default=0)
    ai_model = Column(String(100), nullable=True)
    ai_provider = Column(String(50), nullable=True)
    is_published = Column(Boolean, default=True, index=True)
    is_journey_story = Column(Boolean, default=False, nullable=False, index=True)
    created_at = Column(DateTime(timezone=True), default=utcnow)
    updated_at = Column(DateTime(timezone=True), default=utcnow, onupdate=utcnow)

    language_pair = relationship("LanguagePair", lazy="joined")
    category = relationship("Category", lazy="joined")
    vocabulary = relationship("Vocabulary", back_populates="story", cascade="all, delete-orphan", lazy="select")
    grammar_tips = relationship("GrammarTip", back_populates="story", cascade="all, delete-orphan", lazy="select", order_by="GrammarTip.sort_order")
    quizzes = relationship("Quiz", back_populates="story", cascade="all, delete-orphan", lazy="select", order_by="Quiz.sort_order")
    progress = relationship("UserProgress", back_populates="story", cascade="all, delete-orphan", lazy="select")

class Vocabulary(Base):
    __tablename__ = "vocabulary"

    id = Column(Integer, primary_key=True)
    story_id = Column(Integer, ForeignKey("stories.id", ondelete="CASCADE"), nullable=False, index=True)
    word = Column(String(200), nullable=False, index=True)
    translation = Column(String(200), nullable=False)
    part_of_speech = Column(String(50), nullable=True)
    gender = Column(String(20), nullable=True)
    example_sentence = Column(Text, nullable=True)
    example_translation = Column(Text, nullable=True)
    pronunciation_url = Column(String(500), nullable=True)
    difficulty_rank = Column(Integer, default=1)
    created_at = Column(DateTime(timezone=True), default=utcnow)

    story = relationship("Story", back_populates="vocabulary")
    flashcards = relationship("Flashcard", back_populates="vocabulary", cascade="all, delete-orphan")

class Word(Base):
    __tablename__ = "words"
    __table_args__ = (
        Index("ix_words_lang_level_pos", "language_id", "normalized_level", "part_of_speech"),
    )

    id = Column(Integer, primary_key=True)
    language_id = Column(Integer, ForeignKey("languages.id", ondelete="CASCADE"), nullable=False, index=True)
    lemma = Column(String(200), nullable=False, index=True)
    normalized_level = Column(Enum(CEFRLevel, native_enum=False), nullable=False, index=True)
    native_level = Column(String(50), nullable=True)  # e.g., "JLPT N5", "HSK 1", "BIPA 1", "A1"
    part_of_speech = Column(String(50), nullable=False, index=True)  # noun, verb, adjective, adverb, conjunction, preposition, pronoun, interjection, phrase
    gender = Column(String(20), nullable=True)  # der, die, das, el, la, le, etc.
    phonetic = Column(String(100), nullable=True)  # IPA / Pinyin / Romaji / Furigana
    translation = Column(Text, nullable=False)
    definition = Column(Text, nullable=True)
    example_sentence = Column(Text, nullable=True)
    example_translation = Column(Text, nullable=True)
    audio_url = Column(String(500), nullable=True)
    frequency_rank = Column(Integer, nullable=True)
    created_at = Column(DateTime(timezone=True), default=utcnow)

    language = relationship("Language", lazy="joined")
    flashcards = relationship("Flashcard", back_populates="word", cascade="all, delete-orphan")

class GrammarTip(Base):
    __tablename__ = "grammar_tips"

    id = Column(Integer, primary_key=True)
    story_id = Column(Integer, ForeignKey("stories.id", ondelete="CASCADE"), nullable=False, index=True)
    title = Column(String(200), nullable=False)
    explanation = Column(Text, nullable=False)
    explanation_translated = Column(Text, nullable=True)
    example = Column(Text, nullable=True)
    example_translation = Column(Text, nullable=True)
    sort_order = Column(Integer, default=0)

    story = relationship("Story", back_populates="grammar_tips")

class Quiz(Base):
    __tablename__ = "quizzes"

    id = Column(Integer, primary_key=True)
    story_id = Column(Integer, ForeignKey("stories.id", ondelete="CASCADE"), nullable=False, index=True)
    question_type = Column(String(50), nullable=False)  # multiple_choice, article, fill_blank, true_false
    question = Column(Text, nullable=False)
    question_translated = Column(Text, nullable=True)
    correct_answer = Column(Text, nullable=False)
    wrong_answers = Column(JSON, nullable=True)
    explanation = Column(Text, nullable=True)
    sort_order = Column(Integer, default=0)

    story = relationship("Story", back_populates="quizzes")

class UserProgress(Base):
    __tablename__ = "user_progress"

    id = Column(Integer, primary_key=True)
    story_id = Column(Integer, ForeignKey("stories.id", ondelete="CASCADE"), nullable=False, unique=True, index=True)
    completed_at = Column(DateTime(timezone=True), nullable=True, index=True)
    quiz_score = Column(Integer, nullable=True)  # Percentage 0-100
    quiz_attempts = Column(Integer, default=0)
    is_favorite = Column(Boolean, default=False, index=True)
    last_accessed_at = Column(DateTime(timezone=True), default=utcnow, index=True)

    story = relationship("Story", back_populates="progress")

class Flashcard(Base):
    __tablename__ = "flashcards"
    __table_args__ = (
        Index(
            "ix_flashcards_lang_next_review",
            "origin_language_code",
            "target_language_code",
            "next_review",
        ),
    )

    id = Column(Integer, primary_key=True)
    vocabulary_id = Column(Integer, ForeignKey("vocabulary.id", ondelete="CASCADE"), nullable=True, unique=True, index=True)
    word_id = Column(Integer, ForeignKey("words.id", ondelete="CASCADE"), nullable=True, unique=True, index=True)
    journey_vocabulary_id = Column(Integer, ForeignKey("journey_vocabularies.id", ondelete="SET NULL"), nullable=True, unique=True, index=True)
    snapshot_word = Column(String(200), nullable=True)
    snapshot_translation = Column(String(300), nullable=True)
    snapshot_meta = Column(JSON, nullable=True)
    origin_language_code = Column(String(10), nullable=True, index=True)
    target_language_code = Column(String(10), nullable=True, index=True)
    ease_factor = Column(Float, default=2.5)
    interval_days = Column(Integer, default=0)
    repetitions = Column(Integer, default=0)
    next_review = Column(DateTime(timezone=True), default=utcnow, index=True)
    last_reviewed = Column(DateTime(timezone=True), nullable=True)
    created_at = Column(DateTime(timezone=True), default=utcnow)

    vocabulary = relationship("Vocabulary", back_populates="flashcards", lazy="joined")
    word = relationship("Word", back_populates="flashcards", lazy="joined")
    journey_vocabulary = relationship("JourneyVocabulary", back_populates="flashcards", lazy="joined")

class LearningJourney(Base):
    __tablename__ = "learning_journeys"
    __table_args__ = (
        Index("ix_journeys_pair_status_pinned", "language_pair_id", "status", "is_pinned"),
    )

    id = Column(Integer, primary_key=True)
    language_pair_id = Column(Integer, ForeignKey("language_pairs.id", ondelete="SET NULL"), nullable=True, index=True)
    cefr_level = Column(Enum(CEFRLevel, native_enum=False), nullable=False, index=True)
    title = Column(String(300), nullable=False)
    purpose_input = Column(Text, nullable=False)
    clarifications_json = Column(JSON, nullable=True)
    synthesized_prompt = Column(Text, nullable=False)
    sector_tag = Column(String(120), nullable=True, index=True)
    summary = Column(Text, nullable=True)
    status = Column(
        Enum(JourneyStatus, values_callable=lambda x: [e.value for e in x], native_enum=False),
        default=JourneyStatus.NOT_STARTED,
        nullable=False,
        index=True,
    )
    is_pinned = Column(Boolean, default=False, nullable=False, index=True)
    total_steps = Column(Integer, default=0, nullable=False)
    completed_steps = Column(Integer, default=0, nullable=False)
    ai_model = Column(String(100), nullable=True)
    ai_provider = Column(String(50), nullable=True)
    last_accessed_at = Column(DateTime(timezone=True), default=utcnow, index=True)
    created_at = Column(DateTime(timezone=True), default=utcnow, index=True)
    updated_at = Column(DateTime(timezone=True), default=utcnow, onupdate=utcnow)

    language_pair = relationship("LanguagePair", lazy="joined")
    phases = relationship(
        "JourneyPhase",
        back_populates="journey",
        cascade="all, delete-orphan",
        order_by="JourneyPhase.phase_number",
        lazy="select",
    )

class JourneyPhase(Base):
    __tablename__ = "journey_phases"

    id = Column(Integer, primary_key=True)
    journey_id = Column(Integer, ForeignKey("learning_journeys.id", ondelete="CASCADE"), nullable=False, index=True)
    phase_number = Column(Integer, nullable=False)
    title = Column(String(250), nullable=False)
    title_translated = Column(String(250), nullable=True)
    description = Column(Text, nullable=True)
    milestone_goal = Column(Text, nullable=True)

    journey = relationship("LearningJourney", back_populates="phases")
    steps = relationship(
        "JourneyStep",
        back_populates="phase",
        cascade="all, delete-orphan",
        order_by="JourneyStep.step_order",
        lazy="select",
    )

class JourneyStep(Base):
    __tablename__ = "journey_steps"

    id = Column(Integer, primary_key=True)
    phase_id = Column(Integer, ForeignKey("journey_phases.id", ondelete="CASCADE"), nullable=False, index=True)
    journey_id = Column(Integer, ForeignKey("learning_journeys.id", ondelete="CASCADE"), nullable=False, index=True)
    step_order = Column(Integer, nullable=False)
    step_type = Column(
        Enum(JourneyStepType, values_callable=lambda x: [e.value for e in x], native_enum=False),
        nullable=False,
    )
    title = Column(String(250), nullable=False)
    title_translated = Column(String(250), nullable=True)
    description = Column(Text, nullable=True)
    grammar_focus = Column(String(250), nullable=True)
    story_topic_prompt = Column(Text, nullable=True)
    story_type = Column(String(30), default="dialogue")
    story_id = Column(Integer, ForeignKey("stories.id", ondelete="SET NULL"), nullable=True, index=True)
    checkpoint_questions_json = Column(JSON, nullable=True)
    is_completed = Column(Boolean, default=False, nullable=False, index=True)
    completed_at = Column(DateTime(timezone=True), nullable=True)
    best_score = Column(Integer, nullable=True)

    phase = relationship("JourneyPhase", back_populates="steps")
    story = relationship("Story", lazy="select")
    vocabularies = relationship(
        "JourneyVocabulary",
        back_populates="step",
        cascade="all, delete-orphan",
        order_by="JourneyVocabulary.id",
        lazy="select",
    )

class JourneyVocabulary(Base):
    __tablename__ = "journey_vocabularies"

    id = Column(Integer, primary_key=True)
    journey_id = Column(Integer, ForeignKey("learning_journeys.id", ondelete="CASCADE"), nullable=False, index=True)
    step_id = Column(Integer, ForeignKey("journey_steps.id", ondelete="CASCADE"), nullable=False, index=True)
    word = Column(String(200), nullable=False, index=True)
    translation = Column(String(250), nullable=False)
    part_of_speech = Column(String(50), nullable=True)
    gender = Column(String(20), nullable=True)
    phonetic = Column(String(120), nullable=True)
    example_sentence = Column(Text, nullable=True)
    example_translation = Column(Text, nullable=True)
    pronunciation_url = Column(String(500), nullable=True)
    is_mastered = Column(Boolean, default=False, nullable=False)

    step = relationship("JourneyStep", back_populates="vocabularies")
    flashcards = relationship("Flashcard", back_populates="journey_vocabulary", passive_deletes=True)


class SpeakingPrompt(Base):
    __tablename__ = "speaking_prompts"
    __table_args__ = (
        Index("ix_speaking_prompts_pair_source", "language_pair_id", "source_type", "source_key"),
    )

    id = Column(Integer, primary_key=True)
    language_pair_id = Column(Integer, ForeignKey("language_pairs.id", ondelete="SET NULL"), nullable=True, index=True)
    cefr_level = Column(Enum(CEFRLevel, native_enum=False), nullable=False, index=True)
    source_type = Column(
        Enum(SpeakingSourceType, values_callable=lambda x: [e.value for e in x], native_enum=False),
        default=SpeakingSourceType.TOPIC,
        nullable=False,
        index=True,
    )
    source_key = Column(String(255), nullable=False, index=True)
    story_id = Column(Integer, ForeignKey("stories.id", ondelete="CASCADE"), nullable=True, index=True)
    journey_step_id = Column(Integer, ForeignKey("journey_steps.id", ondelete="CASCADE"), nullable=True, index=True)
    category_slug = Column(String(100), nullable=True)
    title = Column(String(300), nullable=False)
    title_translated = Column(String(300), nullable=True)
    scenario_prompt = Column(Text, nullable=False)
    scenario_prompt_translated = Column(Text, nullable=True)
    guiding_questions_json = Column(JSON, nullable=True)
    word_bank_json = Column(JSON, nullable=False)
    target_duration_seconds = Column(Integer, default=60, nullable=False)
    ai_model = Column(String(100), nullable=True)
    ai_provider = Column(String(50), nullable=True)
    created_at = Column(DateTime(timezone=True), default=utcnow, index=True)

    language_pair = relationship("LanguagePair", lazy="joined")
    attempts = relationship(
        "SpeakingAttempt",
        back_populates="prompt",
        cascade="all, delete-orphan",
        order_by="SpeakingAttempt.created_at.desc()",
        lazy="select",
    )


class SpeakingAttempt(Base):
    __tablename__ = "speaking_attempts"
    __table_args__ = (
        Index("ix_speaking_attempts_pair_created", "language_pair_id", "created_at"),
        Index("ix_speaking_attempts_pair_level_created", "language_pair_id", "cefr_level", "created_at"),
    )

    id = Column(Integer, primary_key=True)
    prompt_id = Column(Integer, ForeignKey("speaking_prompts.id", ondelete="CASCADE"), nullable=False, index=True)
    language_pair_id = Column(Integer, ForeignKey("language_pairs.id", ondelete="SET NULL"), nullable=True, index=True)
    cefr_level = Column(Enum(CEFRLevel, native_enum=False), nullable=False, index=True)
    transcript = Column(Text, nullable=False)
    duration_seconds = Column(Float, default=0.0, nullable=False)
    word_count = Column(Integer, default=0, nullable=False)
    words_per_minute = Column(Float, default=0.0, nullable=False)
    pause_count = Column(Integer, default=0, nullable=False)
    overall_score = Column(Integer, nullable=False)
    rubric_scores_json = Column(JSON, nullable=False)
    performed_cefr = Column(String(20), nullable=False)
    vocab_used_json = Column(JSON, nullable=True)
    vocab_missed_json = Column(JSON, nullable=True)
    error_tags_json = Column(JSON, nullable=True)
    feedback_json = Column(JSON, nullable=False)
    stt_provider = Column(String(50), nullable=True)
    ai_model = Column(String(100), nullable=True)
    ai_provider = Column(String(50), nullable=True)
    flashcards_boosted = Column(Boolean, default=False, nullable=False)
    created_at = Column(DateTime(timezone=True), default=utcnow, index=True)

    prompt = relationship("SpeakingPrompt", back_populates="attempts", lazy="joined")
    language_pair = relationship("LanguagePair", lazy="joined")
