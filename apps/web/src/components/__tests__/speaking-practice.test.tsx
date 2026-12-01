import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";

import { api } from "../../lib/api";
import { LanguagePairProvider } from "../../lib/language-context";
import type { SpeakingAttemptResult, SpeakingPrompt } from "../../types/api";
import { SpeakingPracticePanel } from "../speaking/speaking-practice-panel";

const SAMPLE_PROMPT: SpeakingPrompt = {
  attempts_count: 0,
  best_score: null,
  category_slug: "travel",
  cefr_level: "B1",
  created_at: "2026-12-02T00:00:00Z",
  guiding_questions: [
    "Was möchten Sie bestellen?",
    "Wie möchten Sie bezahlen?",
  ],
  id: 10,
  language_pair: {
    id: 1,
    is_active: true,
    origin_language: { code: "en", id: 1, name: "English" },
    target_language: { code: "de", id: 2, name: "German" },
  },
  scenario_prompt: "Order breakfast at a café in Berlin.",
  scenario_prompt_translated: "Pesan sarapan di kafe Berlin.",
  source_type: "topic",
  target_duration_seconds: 60,
  title: "Im Café bestellen",
  title_translated: "Ordering at a Café",
  word_bank: {
    adjectives: [
      {
        part_of_speech: "adjective",
        translation: "fresh",
        variant_hint: "Comparative: frischer",
        variants: ["frischer", "am frischesten"],
        word: "frisch",
      },
    ],
    connectors: [
      {
        part_of_speech: "connector",
        translation: "firstly",
        variants: ["zuerst", "als Erstes"],
        word: "zuerst",
      },
    ],
    nouns: [
      {
        gender: "der",
        part_of_speech: "noun",
        translation: "coffee",
        variant_hint: "Plural: die Kaffees",
        variants: ["einen Kaffee", "die Kaffees"],
        word: "Kaffee",
      },
    ],
    verbs: [
      {
        example_sentence: "Ich bestelle einen Kaffee.",
        part_of_speech: "verb",
        translation: "to order",
        variant_hint: "Präsens & Perfekt",
        variants: ["ich bestelle", "du bestellst", "hat bestellt"],
        word: "bestellen",
      },
    ],
  },
};

const SAMPLE_ATTEMPT: SpeakingAttemptResult = {
  ai_model: "gemini-3.1-flash-lite",
  ai_provider: "gemini",
  boostable_flashcard_ids: [77],
  cefr_level: "B1",
  created_at: "2026-12-02T00:01:00Z",
  duration_seconds: 25,
  error_tags: ["verb_conjugation"],
  flashcards_boosted: false,
  id: 99,
  journey_step_completed: false,
  next_focus_tip: "Try adding an adjective comparative on your next try.",
  overall_score: 82,
  pause_count: 1,
  performed_cefr: "B1",
  progress_delta: {
    baseline_attempt_count: 1,
    pillar_deltas: {
      grammar_inflection: 2,
      naturalness_clarity: 1,
      task_coherence: 1,
      vocabulary_range: 2,
    },
    score_delta: 6,
    vocab_rate_delta: 20,
    wpm_delta: 8,
  },
  prompt_id: 10,
  prompt_title: "Im Café bestellen",
  rubric_scores: {
    grammar_inflection: 20,
    naturalness_clarity: 20,
    task_coherence: 22,
    vocabulary_range: 20,
  },
  strengths: ["Clear polite café greeting."],
  stt_provider: "groq",
  summary: "Strong B1 café interaction with accurate verb usage.",
  transcript: "Guten Morgen! Ich bestelle einen Kaffee bitte.",
  upgrade_diffs: [
    {
      corrected: "Ich möchte einen Kaffee bestellen.",
      error_tag: "verb_conjugation",
      explanation: "Using möchten sounds extra polite in German cafés.",
      natural: "Ich hätte gern einen Kaffee, bitte.",
      spoken: "Ich bestelle einen Kaffee bitte.",
    },
  ],
  vocab_missed: [
    { part_of_speech: "adjective", translation: "fresh", word: "frisch" },
  ],
  vocab_used: [
    {
      flashcard_id: 77,
      matched_form: "ich bestelle",
      part_of_speech: "verb",
      word: "bestellen",
    },
  ],
  word_count: 7,
  words_per_minute: 42,
};

function renderPanel() {
  localStorage.setItem("linguamaxima_origin_lang", "en");
  vi.spyOn(api, "getLanguages").mockResolvedValue([]);
  const queryClient = new QueryClient({
    defaultOptions: {
      mutations: { retry: false },
      queries: { retry: false },
    },
  });
  return render(
    <QueryClientProvider client={queryClient}>
      <LanguagePairProvider>
        <SpeakingPracticePanel initialPrompt={SAMPLE_PROMPT} />
      </LanguagePairProvider>
    </QueryClientProvider>
  );
}

describe("SpeakingPracticePanel", () => {
  it("renders POS-grouped word bank tabs, variant popover, and Challenge toggle", async () => {
    renderPanel();

    expect(screen.getByText("Im Café bestellen")).toBeInTheDocument();
    expect(screen.getByText("bestellen")).toBeInTheDocument();
    expect(screen.getByText("to order")).toBeInTheDocument();

    // Toggle Challenge Mode hides translations
    fireEvent.click(
      screen.getByRole("button", { name: /Challenge \(Hide Meanings\)/iu })
    );
    expect(screen.queryByText("to order")).not.toBeInTheDocument();

    // Open variant popover for bestellen
    fireEvent.click(screen.getByText("bestellen"));
    expect(await screen.findByText("ich bestelle")).toBeInTheDocument();
    expect(screen.getByText("hat bestellt")).toBeInTheDocument();

    // Switch to Nouns tab (Base UI tabs respond to click/focus)
    const nounsTab = screen.getByRole("tab", { name: /Nouns/iu });
    fireEvent.mouseDown(nounsTab);
    fireEvent.click(nounsTab);
    expect(await screen.findByText("Kaffee")).toBeInTheDocument();
  });

  it("evaluates transcript, highlights spoken variants, displays 0-100 + CEFR report, and supports Retry", async () => {
    const evalSpy = vi
      .spyOn(api, "evaluateSpeakingAttempt")
      .mockResolvedValueOnce(SAMPLE_ATTEMPT);
    const boostSpy = vi
      .spyOn(api, "boostSpeakingFlashcards")
      .mockResolvedValueOnce({
        already_boosted: false,
        attempt_id: 99,
        boosted_count: 1,
        flashcard_ids: [77],
      });

    renderPanel();

    const textarea = screen.getByLabelText(/Spoken Transcript/iu);
    fireEvent.change(textarea, {
      target: { value: "Guten Morgen! Ich bestelle einen Kaffee bitte." },
    });
    fireEvent.click(
      screen.getByRole("button", { name: /Score My Speaking/iu })
    );

    await waitFor(() => {
      expect(evalSpy).toHaveBeenCalledWith(
        expect.objectContaining({
          prompt_id: 10,
          transcript: "Guten Morgen! Ich bestelle einen Kaffee bitte.",
        })
      );
    });

    expect(await screen.findByText("82")).toBeInTheDocument();
    expect(screen.getByText(/Performed CEFR: B1/iu)).toBeInTheDocument();
    expect(screen.getByText("Task & Coherence")).toBeInTheDocument();
    expect(screen.getByText(/Used: .*ich bestelle/iu)).toBeInTheDocument();
    expect(
      screen.getByText("Ich hätte gern einen Kaffee, bitte.")
    ).toBeInTheDocument();

    // Boost matched flashcards button triggers SM-2 boost
    fireEvent.click(
      screen.getByRole("button", { name: /Boost 1 Matched Flashcards/iu })
    );
    await waitFor(() => {
      expect(boostSpy).toHaveBeenCalledWith(99);
    });

    // Retry Same Prompt clears the score report and transcript
    fireEvent.click(
      screen.getByRole("button", { name: /Retry Same Prompt/iu })
    );
    expect(screen.queryByText("Task & Coherence")).not.toBeInTheDocument();
    expect(
      (screen.getByLabelText(/Spoken Transcript/iu) as HTMLTextAreaElement)
        .value
    ).toBe("");
  });
});
