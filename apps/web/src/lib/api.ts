import { env } from "@linguamaxima/env/web";

import type {
  Category,
  CheckpointAnswerSubmission,
  Flashcard,
  FlashcardReviewResult,
  JourneyBulkFlashcardResult,
  JourneyClarifyPayload,
  JourneyClarifyResult,
  JourneyDetail,
  JourneyGeneratePayload,
  JourneyListItem,
  JourneyPromptPreviewPayload,
  JourneyPromptPreviewResult,
  JourneySortBy,
  JourneyStatus,
  JourneyStepCompleteResult,
  JourneyStepPrepareResult,
  Language,
  LanguagePair,
  PaginatedStoriesResult,
  ProgressSummary,
  QuestionResult,
  QuizAnswerSubmission,
  QuizSubmissionResult,
  SpeakingAttemptResult,
  SpeakingEvaluatePayload,
  SpeakingFlashcardBoostResult,
  SpeakingHistoryItem,
  SpeakingPrompt,
  SpeakingPromptPreparePayload,
  SpeakingStats,
  SpeakingTranscribeResult,
  StoryCompleteResult,
  StoryDetail,
  StoryGeneratePayload,
  StoryListItem,
  WordFilterMeta,
  WordItem,
  WordListResponse,
} from "../types/api";

const API_BASE_URL = (env.VITE_API_URL ?? "http://localhost:8000").replace(
  /\/+$/u,
  ""
);

const DEFAULT_TIMEOUT_MS = 20_000;
const AI_TIMEOUT_MS = 90_000;

interface FetchApiOptions extends RequestInit {
  timeoutMs?: number;
}

function encodePathParam(value: number | string): string {
  return encodeURIComponent(String(value));
}

async function fetchApi(
  path: string,
  options: FetchApiOptions = {}
): Promise<Response> {
  const {
    timeoutMs = DEFAULT_TIMEOUT_MS,
    signal: callerSignal,
    ...fetchOpts
  } = options;
  const url = `${API_BASE_URL}${path.startsWith("/") ? path : `/${path}`}`;
  const headers = new Headers(fetchOpts.headers || {});
  if (
    !headers.has("Content-Type") &&
    fetchOpts.body &&
    typeof fetchOpts.body === "string"
  ) {
    headers.set("Content-Type", "application/json");
  }

  let combinedSignal: AbortSignal | undefined = callerSignal ?? undefined;
  if (typeof AbortSignal !== "undefined" && "timeout" in AbortSignal) {
    const timeoutSignal = AbortSignal.timeout(timeoutMs);
    if (callerSignal && "any" in AbortSignal) {
      combinedSignal = AbortSignal.any([callerSignal, timeoutSignal]);
    } else if (!callerSignal) {
      combinedSignal = timeoutSignal;
    }
  }

  const response = await fetch(url, {
    ...fetchOpts,
    headers,
    signal: combinedSignal,
  });

  if (!response.ok) {
    let errorDetail = "API request failed";
    try {
      const errJson = await response.json();
      errorDetail = errJson.detail || JSON.stringify(errJson);
    } catch {
      errorDetail = `${response.status} ${response.statusText}`;
    }
    throw new Error(errorDetail);
  }

  return response;
}

async function request<T>(
  path: string,
  options: FetchApiOptions = {}
): Promise<T> {
  const response = await fetchApi(path, options);
  if (response.status === 204) {
    return undefined as T;
  }
  return response.json();
}

function buildQueryString(
  params?: Record<string, boolean | number | string | undefined>
): string {
  const query = new URLSearchParams();
  if (params) {
    for (const [key, value] of Object.entries(params)) {
      if (value !== undefined && value !== "all" && value !== "") {
        query.set(key, String(value));
      }
    }
  }
  const qs = query.toString();
  return qs ? `?${qs}` : "";
}

export const api = {
  // Stories
  getStories: (params?: {
    category_slug?: string;
    cefr_level?: string;
    include_journey_stories?: boolean;
    is_completed?: boolean;
    is_favorite?: boolean;
    limit?: number;
    origin_language_code?: string;
    page?: number;
    search?: string;
    target_language_code?: string;
  }) => request<StoryListItem[]>(`/api/v1/stories${buildQueryString(params)}`),

  getStoriesPaginated: async (params?: {
    category_slug?: string;
    cefr_level?: string;
    include_journey_stories?: boolean;
    is_completed?: boolean;
    is_favorite?: boolean;
    limit?: number;
    origin_language_code?: string;
    page?: number;
    search?: string;
    target_language_code?: string;
  }): Promise<PaginatedStoriesResult> => {
    const response = await fetchApi(
      `/api/v1/stories${buildQueryString(params)}`
    );
    const items: StoryListItem[] = await response.json();
    const totalHeader = response.headers.get("X-Total-Count");
    const pageHeader = response.headers.get("X-Page");
    const limitHeader = response.headers.get("X-Limit");
    return {
      items,
      limit: limitHeader ? Number(limitHeader) : (params?.limit ?? 20),
      page: pageHeader ? Number(pageHeader) : (params?.page ?? 1),
      total: totalHeader ? Number(totalHeader) : items.length,
    };
  },

  getStory: (id: number | string) =>
    request<StoryDetail>(`/api/v1/stories/${encodePathParam(id)}`),

  generateStory: (payload: StoryGeneratePayload) =>
    request<StoryDetail>("/api/v1/stories/generate", {
      body: JSON.stringify(payload),
      method: "POST",
      timeoutMs: AI_TIMEOUT_MS,
    }),

  toggleFavorite: (storyId: number) =>
    request<{ is_favorite: boolean; story_id: number }>(
      `/api/v1/stories/${encodePathParam(storyId)}/favorite`,
      { method: "PATCH" }
    ),

  markStoryCompleted: (storyId: number) =>
    request<StoryCompleteResult>(
      `/api/v1/stories/${encodePathParam(storyId)}/complete`,
      { method: "POST" }
    ),

  // Categories
  getCategories: () => request<Category[]>("/api/v1/categories"),

  // Languages
  getLanguages: () => request<Language[]>("/api/v1/languages"),

  getLanguagePairs: () => request<LanguagePair[]>("/api/v1/languages/pairs"),

  createLanguagePair: (payload: {
    origin_language_code: string;
    target_language_code: string;
  }) =>
    request<LanguagePair>("/api/v1/languages/pairs", {
      body: JSON.stringify(payload),
      method: "POST",
    }),

  // Flashcards
  getAllFlashcards: (params?: {
    limit?: number;
    origin_language_code?: string;
    page?: number;
    search?: string;
    target_language_code?: string;
  }) => request<Flashcard[]>(`/api/v1/flashcards${buildQueryString(params)}`),

  getDueFlashcards: (params?: {
    limit?: number;
    origin_language_code?: string;
    target_language_code?: string;
  }) =>
    request<Flashcard[]>(`/api/v1/flashcards/due${buildQueryString(params)}`),

  saveFlashcard: (vocabularyId: number) =>
    request<Flashcard>("/api/v1/flashcards", {
      body: JSON.stringify({ vocabulary_id: vocabularyId }),
      method: "POST",
    }),

  reviewFlashcard: (flashcardId: number, quality: number) =>
    request<FlashcardReviewResult>(
      `/api/v1/flashcards/${encodePathParam(flashcardId)}/review`,
      {
        body: JSON.stringify({ quality }),
        method: "PATCH",
      }
    ),

  deleteFlashcard: (flashcardId: number) =>
    request<undefined>(`/api/v1/flashcards/${encodePathParam(flashcardId)}`, {
      method: "DELETE",
    }),

  // Words / Dictionary
  getWords: (params?: {
    lang?: string;
    level?: string;
    page?: number;
    page_size?: number;
    pos?: string;
    search?: string;
  }) => request<WordListResponse>(`/api/v1/words${buildQueryString(params)}`),

  getWordFilters: (lang = "de") =>
    request<WordFilterMeta>(
      `/api/v1/words/filters?lang=${encodeURIComponent(lang)}`
    ),

  getWord: (id: number | string) =>
    request<WordItem>(`/api/v1/words/${encodePathParam(id)}`),

  saveWordFlashcard: (wordId: number) =>
    request<Flashcard>(`/api/v1/words/${encodePathParam(wordId)}/flashcard`, {
      method: "POST",
    }),

  // Quizzes
  checkQuizAnswer: (storyId: number, submission: QuizAnswerSubmission) =>
    request<QuestionResult>(
      `/api/v1/quizzes/${encodePathParam(storyId)}/check`,
      {
        body: JSON.stringify(submission),
        method: "POST",
      }
    ),

  submitQuiz: (storyId: number, answers: QuizAnswerSubmission[]) =>
    request<QuizSubmissionResult>(
      `/api/v1/quizzes/${encodePathParam(storyId)}/submit`,
      {
        body: JSON.stringify({ answers }),
        method: "POST",
      }
    ),

  // Progress
  getProgress: (params?: {
    origin_language_code?: string;
    target_language_code?: string;
    tz_offset_minutes?: number;
  }) => {
    const tzOffset =
      params?.tz_offset_minutes ?? -new Date().getTimezoneOffset();
    return request<ProgressSummary>(
      `/api/v1/progress${buildQueryString({
        ...params,
        tz_offset_minutes: tzOffset,
      })}`
    );
  },

  // TTS Generation
  generateTTS: (text: string, language = "de", voice?: string) =>
    request<{ audio_url: string }>("/api/v1/tts/generate", {
      body: JSON.stringify({ language, text, voice }),
      method: "POST",
      timeoutMs: AI_TIMEOUT_MS,
    }),

  // Learning Journeys
  clarifyJourney: (payload: JourneyClarifyPayload) =>
    request<JourneyClarifyResult>("/api/v1/journeys/clarify", {
      body: JSON.stringify(payload),
      method: "POST",
      timeoutMs: AI_TIMEOUT_MS,
    }),

  previewJourneyPrompt: (payload: JourneyPromptPreviewPayload) =>
    request<JourneyPromptPreviewResult>("/api/v1/journeys/preview-prompt", {
      body: JSON.stringify(payload),
      method: "POST",
      timeoutMs: AI_TIMEOUT_MS,
    }),

  generateJourney: (payload: JourneyGeneratePayload) =>
    request<JourneyDetail>("/api/v1/journeys/generate", {
      body: JSON.stringify(payload),
      method: "POST",
      timeoutMs: AI_TIMEOUT_MS,
    }),

  getJourneys: (params?: {
    cefr_level?: string;
    is_pinned?: boolean;
    limit?: number;
    origin_language_code?: string;
    page?: number;
    search?: string;
    sort_by?: JourneySortBy;
    status?: JourneyStatus | "all";
    target_language_code?: string;
  }) =>
    request<JourneyListItem[]>(`/api/v1/journeys${buildQueryString(params)}`),

  getJourney: (journeyId: number | string) =>
    request<JourneyDetail>(`/api/v1/journeys/${encodePathParam(journeyId)}`),

  activateJourney: (journeyId: number | string) =>
    request<JourneyListItem>(
      `/api/v1/journeys/${encodePathParam(journeyId)}/activate`,
      { method: "PATCH" }
    ),

  toggleJourneyPin: (journeyId: number | string) =>
    request<{ is_pinned: boolean; journey_id: number }>(
      `/api/v1/journeys/${encodePathParam(journeyId)}/pin`,
      { method: "PATCH" }
    ),

  deleteJourney: async (journeyId: number | string) => {
    await fetchApi(`/api/v1/journeys/${encodePathParam(journeyId)}`, {
      method: "DELETE",
    });
  },

  prepareJourneyStep: (journeyId: number | string, stepId: number | string) =>
    request<JourneyStepPrepareResult>(
      `/api/v1/journeys/${encodePathParam(journeyId)}/steps/${encodePathParam(stepId)}/prepare`,
      {
        method: "POST",
        timeoutMs: AI_TIMEOUT_MS,
      }
    ),

  completeJourneyStep: (
    journeyId: number | string,
    stepId: number | string,
    quizAnswers: CheckpointAnswerSubmission[] = []
  ) =>
    request<JourneyStepCompleteResult>(
      `/api/v1/journeys/${encodePathParam(journeyId)}/steps/${encodePathParam(stepId)}/complete`,
      {
        body: JSON.stringify({ quiz_answers: quizAnswers }),
        method: "POST",
      }
    ),

  saveJourneyVocabFlashcard: (vocabId: number) =>
    request<Flashcard>(
      `/api/v1/journeys/vocab/${encodePathParam(vocabId)}/flashcard`,
      { method: "POST" }
    ),

  saveStepVocabsBulk: (journeyId: number | string, stepId: number | string) =>
    request<JourneyBulkFlashcardResult>(
      `/api/v1/journeys/${encodePathParam(journeyId)}/steps/${encodePathParam(stepId)}/flashcards/bulk`,
      { method: "POST" }
    ),

  // Speaking Practice
  prepareSpeakingPrompt: (payload: SpeakingPromptPreparePayload) =>
    request<SpeakingPrompt>("/api/v1/speaking/prompts/prepare", {
      body: JSON.stringify(payload),
      method: "POST",
      timeoutMs: AI_TIMEOUT_MS,
    }),

  getSpeakingPrompt: (promptId: number | string) =>
    request<SpeakingPrompt>(
      `/api/v1/speaking/prompts/${encodePathParam(promptId)}`
    ),

  transcribeSpeakingAudio: (formData: FormData) =>
    request<SpeakingTranscribeResult>("/api/v1/speaking/transcribe", {
      body: formData,
      method: "POST",
      timeoutMs: AI_TIMEOUT_MS,
    }),

  evaluateSpeakingAttempt: (payload: SpeakingEvaluatePayload) =>
    request<SpeakingAttemptResult>("/api/v1/speaking/evaluate", {
      body: JSON.stringify(payload),
      method: "POST",
      timeoutMs: AI_TIMEOUT_MS,
    }),

  boostSpeakingFlashcards: (attemptId: number) =>
    request<SpeakingFlashcardBoostResult>(
      `/api/v1/speaking/attempts/${encodePathParam(attemptId)}/boost-flashcards`,
      { method: "POST" }
    ),

  getSpeakingHistory: (params?: {
    cefr_level?: string;
    limit?: number;
    origin_language_code?: string;
    page?: number;
    prompt_id?: number;
    target_language_code?: string;
  }) =>
    request<SpeakingHistoryItem[]>(
      `/api/v1/speaking/history${buildQueryString(params)}`
    ),

  getSpeakingStats: (params?: {
    cefr_level?: string;
    origin_language_code?: string;
    target_language_code?: string;
  }) =>
    request<SpeakingStats>(`/api/v1/speaking/stats${buildQueryString(params)}`),

  // Helper for full audio URL
  getMediaUrl: (relativePath?: string) => {
    if (!relativePath) {
      return "";
    }
    if (
      relativePath.startsWith("http://") ||
      relativePath.startsWith("https://")
    ) {
      return relativePath;
    }
    return `${API_BASE_URL}${relativePath.startsWith("/") ? relativePath : `/${relativePath}`}`;
  },
};
