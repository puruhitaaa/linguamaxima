import { Badge } from "@linguamaxima/ui/components/badge";
import { Button } from "@linguamaxima/ui/components/button";
import { Input } from "@linguamaxima/ui/components/input";
import { createFileRoute, Link } from "@tanstack/react-router";
import { ArrowRight, Compass, Layers, Mic, Sparkles } from "lucide-react";
import { useMemo, useState } from "react";
import { z } from "zod";

import { SpeakingPracticePanel } from "../components/speaking/speaking-practice-panel";
import { useTranslation } from "../lib/i18n";
import { useLanguagePair } from "../lib/language-context";
import {
  useCategories,
  useDueFlashcards,
  useJourneys,
  useSpeakingHistory,
} from "../lib/queries";
import type {
  CEFRLevel,
  SpeakingPromptPreparePayload,
  SpeakingSourceType,
} from "../types/api";

const CEFR_LEVELS: readonly CEFRLevel[] = ["A1", "A2", "B1", "B2", "C1", "C2"];
const SOURCE_TYPES: readonly SpeakingSourceType[] = [
  "topic",
  "story",
  "journey_step",
  "flashcards",
  "words",
];

const speakSearchSchema = z.object({
  category: z.string().optional(),
  flashcardIds: z.string().optional(),
  journeyId: z.coerce.number().int().positive().optional(),
  level: z.preprocess(
    (v) =>
      typeof v === "string" && (CEFR_LEVELS as readonly string[]).includes(v)
        ? v
        : undefined,
    z.enum(["A1", "A2", "B1", "B2", "C1", "C2"]).optional()
  ),
  source: z.preprocess(
    (v) =>
      typeof v === "string" && (SOURCE_TYPES as readonly string[]).includes(v)
        ? v
        : undefined,
    z.enum(["topic", "story", "journey_step", "flashcards", "words"]).optional()
  ),
  stepId: z.coerce.number().int().positive().optional(),
  storyId: z.coerce.number().int().positive().optional(),
  topic: z.string().optional(),
  words: z.string().optional(),
});

export const Route = createFileRoute("/speak")({
  component: SpeakStudioPage,
  head: () => ({
    meta: [
      { title: "Speaking Studio — LinguaMaxima" },
      {
        content:
          "Practice speaking aloud with POS-grouped word variants, Groq Whisper speech-to-text, and CEFR-anchored scoring.",
        name: "description",
      },
    ],
  }),
  validateSearch: (search: Record<string, unknown>) => {
    const parsed = speakSearchSchema.safeParse(search);
    return parsed.success ? parsed.data : {};
  },
});

function parseNumericIdList(raw?: string): number[] {
  if (!raw) {
    return [];
  }
  return raw
    .split(",")
    .map((part) => Number(part.trim()))
    .filter((num) => Number.isInteger(num) && num > 0);
}

function SpeakStudioPage() {
  const { t, tCategory } = useTranslation();
  const navigate = Route.useNavigate();
  const searchParams = Route.useSearch();
  const { getLanguageFlag, originLanguage, targetLanguage } = useLanguagePair();

  const { data: categories } = useCategories();
  const { data: dueCards } = useDueFlashcards({
    origin_language_code: originLanguage.code,
    target_language_code: targetLanguage.code,
  });
  const { data: activeJourneys } = useJourneys({
    origin_language_code: originLanguage.code,
    sort_by: "recent",
    target_language_code: targetLanguage.code,
  });
  const { data: recentHistory } = useSpeakingHistory({
    limit: 3,
    origin_language_code: originLanguage.code,
    target_language_code: targetLanguage.code,
  });

  const [selectedLevel, setSelectedLevel] = useState<CEFRLevel>(
    searchParams.level ?? "B1"
  );
  const [selectedCategory, setSelectedCategory] = useState<string>(
    searchParams.category ?? "daily-life"
  );
  const [topicInput, setTopicInput] = useState<string>(
    searchParams.topic ?? ""
  );
  const [manualPrepareRequest, setManualPrepareRequest] =
    useState<SpeakingPromptPreparePayload | null>(null);

  const deepLinkPrepareRequest =
    useMemo<SpeakingPromptPreparePayload | null>(() => {
      const base = {
        cefr_level: searchParams.level ?? "B1",
        origin_language_code: originLanguage.code,
        target_language_code: targetLanguage.code,
      };

      if (searchParams.storyId) {
        return {
          ...base,
          source_type: "story",
          story_id: searchParams.storyId,
        };
      }
      if (searchParams.stepId) {
        return {
          ...base,
          journey_step_id: searchParams.stepId,
          source_type: "journey_step",
        };
      }
      const parsedWordIds = parseNumericIdList(searchParams.words);
      if (parsedWordIds.length > 0) {
        return {
          ...base,
          source_type: "words",
          word_ids: parsedWordIds,
        };
      }
      const parsedFlashcardIds = parseNumericIdList(searchParams.flashcardIds);
      if (
        searchParams.source === "flashcards" ||
        parsedFlashcardIds.length > 0
      ) {
        return {
          ...base,
          flashcard_ids: parsedFlashcardIds,
          source_type: "flashcards",
        };
      }
      if (searchParams.topic) {
        return {
          ...base,
          category_slug: searchParams.category,
          source_type: "topic",
          topic_hint: searchParams.topic,
        };
      }
      return null;
    }, [
      originLanguage.code,
      searchParams.category,
      searchParams.flashcardIds,
      searchParams.level,
      searchParams.source,
      searchParams.stepId,
      searchParams.storyId,
      searchParams.topic,
      searchParams.words,
      targetLanguage.code,
    ]);

  const activePrepareRequest = deepLinkPrepareRequest ?? manualPrepareRequest;

  const handleStartTopicSession = () => {
    const cleanTopic = topicInput.trim();
    const payload: SpeakingPromptPreparePayload = {
      category_slug: selectedCategory,
      cefr_level: selectedLevel,
      origin_language_code: originLanguage.code,
      source_type: "topic",
      target_language_code: targetLanguage.code,
      topic_hint: cleanTopic || tCategory(selectedCategory),
    };
    setManualPrepareRequest(payload);
    navigate({
      replace: true,
      search: {
        category: selectedCategory,
        level: selectedLevel,
        source: "topic",
        topic: cleanTopic || tCategory(selectedCategory),
      },
    });
  };

  const handleLaunchFlashcardsSpeaking = () => {
    const ids = (dueCards ?? []).slice(0, 8).map((c) => c.id);
    navigate({
      search: {
        flashcardIds: ids.length > 0 ? ids.join(",") : undefined,
        level: selectedLevel,
        source: "flashcards",
      },
    });
  };

  const topJourney = activeJourneys?.[0];

  return (
    <div className="min-h-screen bg-background text-foreground">
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-8 space-y-8">
        {/* Hero & Session Setup Card */}
        <section className="rounded-3xl border border-border bg-gradient-to-r from-sky-500/10 via-card to-card p-6 sm:p-8 space-y-6">
          <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-6">
            <div className="space-y-2.5 max-w-2xl">
              <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-sky-500/10 border border-sky-500/20 text-sky-600 dark:text-sky-300 text-xs font-semibold">
                <Mic className="size-3.5" />
                <span>{t("speaking.studioBadge")}</span>
                <span className="text-muted-foreground">•</span>
                <span>
                  {getLanguageFlag(originLanguage.code)}{" "}
                  {originLanguage.code.toUpperCase()} →{" "}
                  {getLanguageFlag(targetLanguage.code)} {targetLanguage.name}
                </span>
              </div>
              <h1 className="text-2xl sm:text-3xl font-extrabold text-foreground tracking-tight">
                {t("speaking.studioTitle")}
              </h1>
              <p className="text-sm text-muted-foreground leading-relaxed">
                {t("speaking.studioSubtitle")}
              </p>
            </div>

            <div className="flex flex-wrap items-center gap-2.5 shrink-0">
              {topJourney && (
                <Link
                  to="/journeys/$journeyId"
                  params={{ journeyId: String(topJourney.id) }}
                  className="inline-flex items-center gap-2 rounded-xl border border-emerald-500/30 bg-emerald-500/10 px-3.5 py-2 text-xs font-semibold text-emerald-700 dark:text-emerald-300 hover:bg-emerald-500/20 transition-colors"
                >
                  <Compass className="size-3.5" />
                  <span>{topJourney.title}</span>
                  <ArrowRight className="size-3.5" />
                </Link>
              )}
              <Button
                type="button"
                variant="outline"
                onClick={handleLaunchFlashcardsSpeaking}
                className="gap-1.5 rounded-xl text-xs font-semibold border-sky-500/30 bg-sky-500/10 text-sky-700 dark:text-sky-300 hover:bg-sky-500/20 cursor-pointer"
              >
                <Layers className="size-3.5" />
                <span>
                  Speak with Flashcards
                  {dueCards && dueCards.length > 0
                    ? ` (${Math.min(8, dueCards.length)})`
                    : ""}
                </span>
              </Button>
            </div>
          </div>

          {/* Topic & CEFR Builder */}
          <div className="rounded-2xl border border-border bg-background/80 p-4 sm:p-5 space-y-4">
            <div className="flex flex-col md:flex-row md:items-center gap-3">
              <div className="flex items-center gap-1.5 flex-wrap">
                {CEFR_LEVELS.map((lvl) => (
                  <button
                    key={lvl}
                    type="button"
                    onClick={() => setSelectedLevel(lvl)}
                    className={`px-3 py-1.5 rounded-xl text-xs font-bold border transition-colors cursor-pointer ${
                      selectedLevel === lvl
                        ? "bg-sky-500 text-white border-sky-500"
                        : "bg-card text-muted-foreground border-border hover:text-foreground"
                    }`}
                  >
                    {lvl}
                  </button>
                ))}
              </div>

              <div className="flex-1 flex flex-col sm:flex-row gap-2.5">
                <Input
                  value={topicInput}
                  onChange={(e) => setTopicInput(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === "Enter") {
                      handleStartTopicSession();
                    }
                  }}
                  placeholder={t("speaking.topicPlaceholder")}
                  aria-label="Speaking topic"
                  className="h-9 bg-card border-border rounded-xl text-xs sm:text-sm"
                />
                <Button
                  type="button"
                  onClick={handleStartTopicSession}
                  className="bg-sky-500 hover:bg-sky-600 text-white font-semibold gap-2 rounded-xl h-9 px-4 text-xs shrink-0 cursor-pointer"
                >
                  <Sparkles className="size-3.5" />
                  <span>{t("speaking.startSessionBtn")}</span>
                </Button>
              </div>
            </div>

            {categories && categories.length > 0 && (
              <div className="overflow-x-auto max-w-full [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
                <div className="flex items-center gap-1.5 w-max sm:w-auto">
                  {categories.map((cat) => (
                    <button
                      key={cat.slug}
                      type="button"
                      onClick={() => setSelectedCategory(cat.slug)}
                      className={`px-3 py-1 rounded-full text-xs font-medium transition-colors whitespace-nowrap cursor-pointer ${
                        selectedCategory === cat.slug
                          ? "bg-foreground text-background font-semibold"
                          : "bg-card text-muted-foreground border border-border hover:text-foreground"
                      }`}
                    >
                      {tCategory(cat.slug)}
                    </button>
                  ))}
                </div>
              </div>
            )}
          </div>
        </section>

        {/* Active Speaking Session Workspace */}
        {activePrepareRequest ? (
          <SpeakingPracticePanel prepareRequest={activePrepareRequest} />
        ) : (
          recentHistory &&
          recentHistory.length > 0 && (
            <section className="space-y-3">
              <div className="flex items-center justify-between">
                <h2 className="text-sm font-bold uppercase tracking-wider text-muted-foreground">
                  Recent Speaking Sessions
                </h2>
                <Link
                  to="/progress"
                  search={{ level: "all", tab: "speaking" }}
                  className="text-xs font-semibold text-sky-600 dark:text-sky-400 hover:underline"
                >
                  View All Speaking History →
                </Link>
              </div>
              <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
                {recentHistory.map((item) => (
                  <div
                    key={item.id}
                    className="rounded-2xl border border-border bg-card p-4 space-y-2"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <Badge variant="outline" className="text-[11px]">
                        {item.cefr_level} → {item.performed_cefr}
                      </Badge>
                      <span className="text-sm font-black text-foreground">
                        {item.overall_score}/100
                      </span>
                    </div>
                    <h3 className="text-sm font-bold text-foreground line-clamp-1">
                      {item.prompt_title}
                    </h3>
                    <p className="text-xs text-muted-foreground line-clamp-2">
                      {item.summary}
                    </p>
                  </div>
                ))}
              </div>
            </section>
          )
        )}
      </div>
    </div>
  );
}
