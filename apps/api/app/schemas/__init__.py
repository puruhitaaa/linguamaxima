from datetime import datetime
from typing import Annotated, Literal

from pydantic import BaseModel, ConfigDict, Field, StringConstraints, model_validator

from app.models import CEFRLevel, JourneyStatus, JourneyStepType, ProficiencyFramework, SpeakingSourceType

LanguageCode = Annotated[
    str,
    StringConstraints(strip_whitespace=True, min_length=2, max_length=10, pattern=r"^[a-zA-Z-]+$"),
]


# ----------------- Base / Common -----------------
class ORMModel(BaseModel):
    model_config = ConfigDict(from_attributes=True)

# ----------------- Languages -----------------
class LanguageResponse(ORMModel):
    id: int
    code: str
    name: str
    native_name: str | None = None
    proficiency_framework: ProficiencyFramework = ProficiencyFramework.CEFR

class LanguagePairResponse(ORMModel):
    id: int
    origin_language: LanguageResponse
    target_language: LanguageResponse
    is_active: bool

class LanguagePairCreateRequest(BaseModel):
    origin_language_code: LanguageCode
    target_language_code: LanguageCode

    @model_validator(mode="after")
    def validate_distinct_languages(self) -> "LanguagePairCreateRequest":
        if self.origin_language_code.lower() == self.target_language_code.lower():
            raise ValueError("origin_language_code and target_language_code must differ.")
        return self

# ----------------- Categories -----------------
class CategoryResponse(ORMModel):
    id: int
    name: str
    slug: str
    icon: str | None = None

# ----------------- Words / Dictionary -----------------
class WordBase(BaseModel):
    lemma: str
    normalized_level: CEFRLevel
    native_level: str | None = None
    part_of_speech: str
    gender: str | None = None
    phonetic: str | None = None
    translation: str
    definition: str | None = None
    example_sentence: str | None = None
    example_translation: str | None = None
    audio_url: str | None = None
    frequency_rank: int | None = None

class WordResponse(WordBase, ORMModel):
    id: int
    language_id: int
    is_saved_as_flashcard: bool | None = False
    created_at: datetime

class WordListResponse(BaseModel):
    items: list[WordResponse]
    total: int
    page: int
    page_size: int
    total_pages: int
    has_next: bool = False
    has_prev: bool = False

class FilterCountItem(BaseModel):
    key: str
    label: str
    count: int

class WordFilterMetaResponse(BaseModel):
    language_code: str
    language_name: str
    proficiency_framework: ProficiencyFramework
    total_words: int
    levels: list[FilterCountItem]
    parts_of_speech: list[FilterCountItem]

class WordSaveFlashcardRequest(BaseModel):
    word_id: int = Field(ge=1)

# ----------------- Vocabulary -----------------
class VocabularyBase(BaseModel):
    word: str
    translation: str
    part_of_speech: str | None = None
    gender: str | None = None
    example_sentence: str | None = None
    example_translation: str | None = None
    pronunciation_url: str | None = None
    difficulty_rank: int = 1

class VocabularyResponse(VocabularyBase, ORMModel):
    id: int
    story_id: int
    is_saved_as_flashcard: bool | None = False
    story_language_code: str | None = None

# ----------------- Grammar Tips -----------------
class GrammarTipBase(BaseModel):
    title: str
    explanation: str
    explanation_translated: str | None = None
    example: str | None = None
    example_translation: str | None = None
    sort_order: int = 0

class GrammarTipResponse(GrammarTipBase, ORMModel):
    id: int
    story_id: int

# ----------------- Quizzes -----------------
class QuizBase(BaseModel):
    question_type: str
    question: str
    question_translated: str | None = None
    correct_answer: str
    wrong_answers: list[str] | None = Field(default_factory=list)
    explanation: str | None = None
    sort_order: int = 0

class QuizResponse(ORMModel):
    id: int
    story_id: int
    question_type: str
    question: str
    question_translated: str | None = None
    options: list[str] = Field(default_factory=list)
    explanation: str | None = None
    sort_order: int = 0

class QuizSubmissionItem(BaseModel):
    question_id: int = Field(ge=1)
    selected_answer: str = Field(min_length=1, max_length=500)

class QuizSubmissionRequest(BaseModel):
    answers: list[QuizSubmissionItem] = Field(min_length=1, max_length=25)

class QuestionResult(BaseModel):
    question_id: int
    question: str
    selected_answer: str
    correct_answer: str
    is_correct: bool
    explanation: str | None = None

class QuizSubmissionResponse(BaseModel):
    story_id: int
    total_questions: int
    correct_answers: int
    score_percentage: int
    passed: bool
    results: list[QuestionResult]

# ----------------- Progress -----------------
class UserProgressResponse(ORMModel):
    id: int
    story_id: int
    completed_at: datetime | None = None
    quiz_score: int | None = None
    quiz_attempts: int = 0
    is_favorite: bool = False
    last_accessed_at: datetime | None = None

class ProgressSummaryResponse(BaseModel):
    total_stories_read: int
    total_stories_available: int
    total_words_learned: int
    flashcards_due_today: int
    current_streak_days: int
    average_quiz_score: float
    total_speaking_sessions: int = 0
    average_speaking_score: float | None = None
    latest_performed_cefr: str | None = None

class FavoriteToggleResponse(BaseModel):
    story_id: int
    is_favorite: bool

class StoryCompleteResponse(BaseModel):
    story_id: int
    is_completed: bool
    completed_at: datetime

# ----------------- Flashcards -----------------
class JourneyVocabularyResponse(ORMModel):
    id: int
    journey_id: int
    step_id: int
    word: str
    translation: str
    part_of_speech: str | None = None
    gender: str | None = None
    phonetic: str | None = None
    example_sentence: str | None = None
    example_translation: str | None = None
    pronunciation_url: str | None = None
    is_mastered: bool = False
    is_saved_as_flashcard: bool = False

class FlashcardResponse(ORMModel):
    id: int
    vocabulary_id: int | None = None
    vocabulary: VocabularyResponse | None = None
    word_id: int | None = None
    word: WordResponse | None = None
    journey_vocabulary_id: int | None = None
    journey_vocabulary: JourneyVocabularyResponse | None = None
    snapshot_word: str | None = None
    snapshot_translation: str | None = None
    snapshot_meta: dict[str, object] | None = None
    origin_language_code: str | None = None
    target_language_code: str | None = None
    ease_factor: float
    interval_days: int
    repetitions: int
    next_review: datetime
    last_reviewed: datetime | None = None
    created_at: datetime

class FlashcardCreateRequest(BaseModel):
    vocabulary_id: int | None = Field(default=None, ge=1)
    word_id: int | None = Field(default=None, ge=1)
    journey_vocabulary_id: int | None = Field(default=None, ge=1)

    @model_validator(mode="after")
    def validate_single_target(self) -> "FlashcardCreateRequest":
        if (
            self.vocabulary_id is None
            and self.word_id is None
            and self.journey_vocabulary_id is None
        ):
            raise ValueError(
                "One of vocabulary_id, word_id, or journey_vocabulary_id must be provided."
            )
        return self

class FlashcardReviewRequest(BaseModel):
    # Quality rating: 0 (Again/Blackout), 3 (Hard), 4 (Good), 5 (Easy)
    quality: int = Field(ge=0, le=5)

class FlashcardReviewResponse(BaseModel):
    id: int
    ease_factor: float
    interval_days: int
    repetitions: int
    next_review: datetime
    message: str

# ----------------- Stories -----------------
class StoryListItemResponse(ORMModel):
    id: int
    title: str
    title_translated: str | None = None
    summary: str | None = None
    cefr_level: CEFRLevel
    category: CategoryResponse | None = None
    language_pair: LanguagePairResponse | None = None
    image_url: str | None = None
    audio_url: str | None = None
    estimated_reading_minutes: int
    word_count: int
    is_favorite: bool = False
    is_completed: bool = False
    quiz_score: int | None = None
    created_at: datetime

class StoryDetailResponse(ORMModel):
    id: int
    title: str
    title_translated: str | None = None
    content: str
    content_translated: str | None = None
    summary: str | None = None
    cefr_level: CEFRLevel
    category: CategoryResponse | None = None
    language_pair: LanguagePairResponse | None = None
    image_url: str | None = None
    audio_url: str | None = None
    estimated_reading_minutes: int
    word_count: int
    ai_model: str | None = None
    ai_provider: str | None = None
    is_favorite: bool = False
    is_completed: bool = False
    quiz_score: int | None = None
    vocabulary: list[VocabularyResponse] = Field(default_factory=list)
    grammar_tips: list[GrammarTipResponse] = Field(default_factory=list)
    quizzes: list[QuizResponse] = Field(default_factory=list)
    created_at: datetime

class StoryGenerateRequest(BaseModel):
    cefr_level: CEFRLevel = CEFRLevel.A1
    category_slug: str = Field(default="travel", max_length=100, pattern=r"^[a-z0-9-]+$")
    topic_hint: str | None = Field(default=None, max_length=200)
    target_language_code: LanguageCode = "de"
    origin_language_code: LanguageCode = "id"
    story_type: Literal["auto", "dialogue", "monologue"] | None = "auto"

# ----------------- AI Structured Output Schemas -----------------
class GeneratedVocabularyItem(BaseModel):
    word: str
    translation: str
    part_of_speech: str | None = "noun"
    gender: str | None = None  # "der", "die", "das" for German nouns
    example_sentence: str | None = None
    example_translation: str | None = None
    difficulty_rank: int = 1
    pronunciation_url: str | None = None

class GeneratedGrammarTip(BaseModel):
    title: str
    explanation: str
    explanation_translated: str | None = None
    example: str | None = None
    example_translation: str | None = None

class GeneratedQuizQuestion(BaseModel):
    question_type: str = "multiple_choice"  # multiple_choice, article, fill_blank, true_false
    question: str
    question_translated: str | None = None
    correct_answer: str
    wrong_answers: list[str] = Field(default_factory=list)
    explanation: str | None = None

class GeneratedStoryBundle(BaseModel):
    title: str
    title_translated: str
    speaker_name: str | None = None
    speaker_gender: str | None = None  # "male", "female", or None
    speaker_genders: dict[str, str] | None = None  # Optional {"Speaker": "male" | "female"} map for dialogues
    content: str
    content_translated: str
    summary: str
    vocabulary: list[GeneratedVocabularyItem] = Field(default_factory=list)
    grammar_tips: list[GeneratedGrammarTip] = Field(default_factory=list)
    quiz_questions: list[GeneratedQuizQuestion] = Field(default_factory=list)

# ----------------- Learning Journeys -----------------
class ClarificationAnswerItem(BaseModel):
    question_id: str = Field(min_length=1, max_length=80)
    question: str = Field(min_length=1, max_length=300)
    answer: str = Field(max_length=500)

class ClarificationQuestionItem(BaseModel):
    id: str
    question: str
    hint: str | None = None
    input_type: Literal["chips", "multi_chips", "text"] = "chips"
    suggested_options: list[str] = Field(default_factory=list)

class JourneyClarifyRequest(BaseModel):
    purpose: str = Field(min_length=2, max_length=500)
    origin_language_code: LanguageCode = "id"
    target_language_code: LanguageCode = "de"
    answers: list[ClarificationAnswerItem] = Field(default_factory=list, max_length=10)
    round: int = Field(default=1, ge=1, le=3)

class JourneyClarifyResponse(BaseModel):
    is_sufficient: bool
    confidence_reason: str
    questions: list[ClarificationQuestionItem] = Field(default_factory=list)
    draft_summary: str
    recommended_sector_tag: str | None = None
    synthesized_prompt: str | None = None

class JourneyPromptPreviewRequest(BaseModel):
    purpose: str = Field(min_length=2, max_length=500)
    clarifications: list[ClarificationAnswerItem] = Field(default_factory=list, max_length=10)
    cefr_level: CEFRLevel = CEFRLevel.B1
    origin_language_code: LanguageCode = "id"
    target_language_code: LanguageCode = "de"

class JourneyPromptPreviewResponse(BaseModel):
    synthesized_prompt: str
    summary: str
    recommended_sector_tag: str | None = None
    estimated_phases: int = 3
    estimated_vocab_count: int = 24

class JourneyGenerateRequest(BaseModel):
    purpose: str = Field(min_length=2, max_length=500)
    clarifications: list[ClarificationAnswerItem] = Field(default_factory=list, max_length=10)
    cefr_level: CEFRLevel = CEFRLevel.B1
    origin_language_code: LanguageCode = "id"
    target_language_code: LanguageCode = "de"
    custom_prompt_override: str | None = Field(default=None, max_length=2000)

class CheckpointQuestionItem(BaseModel):
    id: str
    question_type: str = "multiple_choice"
    question: str
    question_translated: str | None = None
    options: list[str] = Field(default_factory=list)
    explanation: str | None = None

class JourneyStepResponse(ORMModel):
    id: int
    phase_id: int
    journey_id: int
    step_order: int
    step_type: JourneyStepType
    title: str
    title_translated: str | None = None
    description: str | None = None
    grammar_focus: str | None = None
    story_type: str | None = None
    story_id: int | None = None
    is_story_prepared: bool = False
    is_completed: bool = False
    completed_at: datetime | None = None
    best_score: int | None = None
    vocabularies: list[JourneyVocabularyResponse] = Field(default_factory=list)
    checkpoint_questions: list[CheckpointQuestionItem] = Field(default_factory=list)

class JourneyPhaseResponse(ORMModel):
    id: int
    journey_id: int
    phase_number: int
    title: str
    title_translated: str | None = None
    description: str | None = None
    milestone_goal: str | None = None
    steps: list[JourneyStepResponse] = Field(default_factory=list)

class JourneyListItemResponse(ORMModel):
    id: int
    title: str
    purpose_input: str
    sector_tag: str | None = None
    summary: str | None = None
    cefr_level: CEFRLevel
    language_pair: LanguagePairResponse | None = None
    status: JourneyStatus
    is_pinned: bool = False
    total_steps: int = 0
    completed_steps: int = 0
    progress_percentage: int = 0
    total_vocab_count: int = 0
    mastered_vocab_count: int = 0
    next_step_id: int | None = None
    next_step_title: str | None = None
    last_accessed_at: datetime | None = None
    created_at: datetime

class JourneyDetailResponse(JourneyListItemResponse):
    clarifications: list[ClarificationAnswerItem] = Field(default_factory=list)
    synthesized_prompt: str
    ai_model: str | None = None
    ai_provider: str | None = None
    phases: list[JourneyPhaseResponse] = Field(default_factory=list)

class JourneyStepPrepareResponse(BaseModel):
    step: JourneyStepResponse
    story_id: int | None = None
    newly_generated: bool = False

class CheckpointAnswerSubmission(BaseModel):
    question_id: str = Field(min_length=1, max_length=80)
    selected_answer: str = Field(min_length=1, max_length=500)

class JourneyStepCompleteRequest(BaseModel):
    quiz_answers: list[CheckpointAnswerSubmission] = Field(default_factory=list, max_length=25)

class CheckpointQuestionResult(BaseModel):
    question_id: str
    question: str
    selected_answer: str
    correct_answer: str
    is_correct: bool
    explanation: str | None = None

class JourneyStepCompleteResponse(BaseModel):
    step_id: int
    is_completed: bool
    score_percentage: int | None = None
    passed: bool = True
    results: list[CheckpointQuestionResult] = Field(default_factory=list)
    journey_completed_steps: int
    journey_total_steps: int
    journey_status: JourneyStatus

class JourneyPinToggleResponse(BaseModel):
    journey_id: int
    is_pinned: bool

class JourneyBulkFlashcardResponse(BaseModel):
    saved_count: int
    already_saved_count: int
    flashcard_ids: list[int] = Field(default_factory=list)

# ----------------- AI Journey Structured Output Schemas -----------------
class GeneratedClarificationResult(BaseModel):
    is_sufficient: bool = False
    confidence_reason: str
    questions: list[ClarificationQuestionItem] = Field(default_factory=list)
    draft_summary: str
    recommended_sector_tag: str | None = None
    synthesized_prompt: str | None = None

class GeneratedPromptSynthesis(BaseModel):
    synthesized_prompt: str
    summary: str
    recommended_sector_tag: str | None = None

class GeneratedJourneyVocabItem(BaseModel):
    word: str
    translation: str
    part_of_speech: str | None = "noun"
    gender: str | None = None
    phonetic: str | None = None
    example_sentence: str | None = None
    example_translation: str | None = None

class GeneratedCheckpointQuestion(BaseModel):
    id: str
    question_type: str = "multiple_choice"
    question: str
    question_translated: str | None = None
    correct_answer: str
    wrong_answers: list[str] = Field(default_factory=list)
    explanation: str | None = None

class GeneratedJourneyStep(BaseModel):
    step_type: JourneyStepType
    title: str
    title_translated: str | None = None
    description: str | None = None
    grammar_focus: str | None = None
    story_topic_prompt: str | None = None
    story_type: str | None = "dialogue"
    vocabularies: list[GeneratedJourneyVocabItem] = Field(default_factory=list)
    checkpoint_questions: list[GeneratedCheckpointQuestion] = Field(default_factory=list)

class GeneratedJourneyPhase(BaseModel):
    phase_number: int
    title: str
    title_translated: str | None = None
    description: str | None = None
    milestone_goal: str | None = None
    steps: list[GeneratedJourneyStep] = Field(default_factory=list)

class GeneratedJourneyCurriculum(BaseModel):
    title: str
    sector_tag: str | None = None
    summary: str
    phases: list[GeneratedJourneyPhase] = Field(default_factory=list)


# ----------------- Speaking Practice & Scoring -----------------
class WordBankItem(BaseModel):
    word: str
    translation: str
    part_of_speech: str
    gender: str | None = None
    phonetic: str | None = None
    variants: list[str] = Field(default_factory=list)
    variant_hint: str | None = None
    example_sentence: str | None = None
    example_translation: str | None = None
    flashcard_id: int | None = None


class SpeakingWordBank(BaseModel):
    verbs: list[WordBankItem] = Field(default_factory=list)
    nouns: list[WordBankItem] = Field(default_factory=list)
    adjectives: list[WordBankItem] = Field(default_factory=list)
    connectors: list[WordBankItem] = Field(default_factory=list)


class GeneratedSpeakingPromptBundle(BaseModel):
    title: str
    title_translated: str
    scenario_prompt: str
    scenario_prompt_translated: str
    guiding_questions: list[str] = Field(default_factory=list)
    target_duration_seconds: int = 60
    word_bank: SpeakingWordBank


class SpeakingPromptPrepareRequest(BaseModel):
    source_type: SpeakingSourceType = SpeakingSourceType.TOPIC
    origin_language_code: LanguageCode = "id"
    target_language_code: LanguageCode = "de"
    cefr_level: CEFRLevel = CEFRLevel.B1
    topic_hint: str | None = Field(default=None, max_length=250)
    category_slug: str | None = Field(default=None, max_length=100, pattern=r"^[a-z0-9-]+$")
    story_id: int | None = Field(default=None, ge=1)
    journey_step_id: int | None = Field(default=None, ge=1)
    word_ids: list[int] = Field(default_factory=list, max_length=15)
    flashcard_ids: list[int] = Field(default_factory=list, max_length=15)
    force_regenerate: bool = False


class SpeakingPromptResponse(ORMModel):
    id: int
    language_pair: LanguagePairResponse | None = None
    cefr_level: CEFRLevel
    source_type: SpeakingSourceType
    story_id: int | None = None
    journey_step_id: int | None = None
    category_slug: str | None = None
    title: str
    title_translated: str | None = None
    scenario_prompt: str
    scenario_prompt_translated: str | None = None
    guiding_questions: list[str] = Field(default_factory=list)
    word_bank: SpeakingWordBank
    target_duration_seconds: int = 60
    ai_model: str | None = None
    ai_provider: str | None = None
    attempts_count: int = 0
    best_score: int | None = None
    created_at: datetime


class SpeakingTranscribeResponse(BaseModel):
    transcript: str
    duration_seconds: float
    word_count: int
    words_per_minute: float
    pause_count: int
    stt_provider: str
    language_detected: str | None = None
    pronunciation_note: str | None = None


class SpeakingRubricScores(BaseModel):
    task_coherence: int = Field(ge=0, le=25)
    grammar_inflection: int = Field(ge=0, le=25)
    vocabulary_range: int = Field(ge=0, le=25)
    naturalness_clarity: int = Field(ge=0, le=25)


class SpeakingUpgradeDiff(BaseModel):
    spoken: str
    corrected: str
    natural: str
    explanation: str
    error_tag: str | None = None


class GeneratedSpeakingEvaluation(BaseModel):
    rubric_scores: SpeakingRubricScores
    performed_cefr: str
    summary: str
    strengths: list[str] = Field(default_factory=list)
    upgrade_diffs: list[SpeakingUpgradeDiff] = Field(default_factory=list)
    error_tags: list[str] = Field(default_factory=list)
    next_focus_tip: str


class VocabUsedItem(BaseModel):
    word: str
    matched_form: str
    part_of_speech: str
    flashcard_id: int | None = None


class VocabMissedItem(BaseModel):
    word: str
    translation: str
    part_of_speech: str


class SpeakingProgressDelta(BaseModel):
    baseline_attempt_count: int = 0
    score_delta: float | None = None
    wpm_delta: float | None = None
    vocab_rate_delta: float | None = None
    pillar_deltas: dict[str, float] = Field(default_factory=dict)


class SpeakingEvaluateRequest(BaseModel):
    prompt_id: int = Field(ge=1)
    transcript: str = Field(min_length=2, max_length=8000)
    duration_seconds: float = Field(default=30.0, ge=0.5, le=600.0)
    words_per_minute: float = Field(default=0.0, ge=0.0, le=400.0)
    pause_count: int = Field(default=0, ge=0, le=200)
    stt_provider: str | None = Field(default=None, max_length=50)
    pronunciation_note: str | None = Field(default=None, max_length=1500)


class SpeakingAttemptResponse(ORMModel):
    id: int
    prompt_id: int
    prompt_title: str | None = None
    cefr_level: CEFRLevel
    language_pair: LanguagePairResponse | None = None
    transcript: str
    duration_seconds: float
    word_count: int
    words_per_minute: float
    pause_count: int
    overall_score: int
    rubric_scores: SpeakingRubricScores
    performed_cefr: str
    summary: str
    strengths: list[str] = Field(default_factory=list)
    upgrade_diffs: list[SpeakingUpgradeDiff] = Field(default_factory=list)
    error_tags: list[str] = Field(default_factory=list)
    next_focus_tip: str
    pronunciation_note: str | None = None
    vocab_used: list[VocabUsedItem] = Field(default_factory=list)
    vocab_missed: list[VocabMissedItem] = Field(default_factory=list)
    progress_delta: SpeakingProgressDelta
    boostable_flashcard_ids: list[int] = Field(default_factory=list)
    flashcards_boosted: bool = False
    journey_step_completed: bool = False
    stt_provider: str | None = None
    ai_model: str | None = None
    ai_provider: str | None = None
    created_at: datetime


class SpeakingHistoryItemResponse(ORMModel):
    id: int
    prompt_id: int
    prompt_title: str
    source_type: SpeakingSourceType
    cefr_level: CEFRLevel
    overall_score: int
    performed_cefr: str
    rubric_scores: SpeakingRubricScores
    words_per_minute: float
    word_count: int
    duration_seconds: float
    vocab_used_count: int
    vocab_total_count: int
    error_tags: list[str] = Field(default_factory=list)
    transcript: str
    summary: str
    upgrade_diffs: list[SpeakingUpgradeDiff] = Field(default_factory=list)
    next_focus_tip: str | None = None
    created_at: datetime


class SpeakingErrorTagStat(BaseModel):
    tag: str
    count: int
    recent_count: int = 0
    previous_count: int = 0


class SpeakingScoreTrendPoint(BaseModel):
    attempt_id: int
    prompt_title: str
    cefr_level: CEFRLevel
    overall_score: int
    performed_cefr: str
    words_per_minute: float
    created_at: datetime


class SpeakingStatsResponse(BaseModel):
    total_sessions: int = 0
    average_score: float | None = None
    average_wpm: float | None = None
    latest_performed_cefr: str | None = None
    average_rubric: dict[str, float] = Field(default_factory=dict)
    top_error_tags: list[SpeakingErrorTagStat] = Field(default_factory=list)
    score_trend: list[SpeakingScoreTrendPoint] = Field(default_factory=list)


class SpeakingFlashcardBoostResponse(BaseModel):
    attempt_id: int
    boosted_count: int
    already_boosted: bool = False
    flashcard_ids: list[int] = Field(default_factory=list)
