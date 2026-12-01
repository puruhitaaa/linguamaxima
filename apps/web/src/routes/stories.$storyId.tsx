import { Button, buttonVariants } from "@linguamaxima/ui/components/button";
import { Skeleton } from "@linguamaxima/ui/components/skeleton";
import {
  Tabs,
  TabsContent,
  TabsList,
  TabsTrigger,
} from "@linguamaxima/ui/components/tabs";
import { Link, createFileRoute } from "@tanstack/react-router";
import {
  ArrowLeft,
  BookOpen,
  Bookmark,
  Check,
  CheckCircle2,
  GraduationCap,
  Heart,
  HelpCircle,
  Layers,
  Mic,
  Sparkles,
  Type,
  Volume2,
} from "lucide-react";
import { memo, useCallback, useEffect, useRef, useState } from "react";
import { z } from "zod";

import { AudioPlayer } from "../components/audio-player";
import type { AudioPlayerHandle } from "../components/audio-player";
import {
  GENDER_BADGE_STYLE,
  InteractiveStoryText,
} from "../components/interactive-story-text";
import { QuizSection } from "../components/quiz-section";
import { SpeakingPracticePanel } from "../components/speaking/speaking-practice-panel";
import { useStoryAudioSync } from "../hooks/use-story-audio-sync";
import { api } from "../lib/api";
import { playPronunciationAudio } from "../lib/audio";
import { useTranslation } from "../lib/i18n";
import {
  queryKeys,
  useCompleteJourneyStep,
  useMarkStoryCompleted,
  useSaveFlashcard,
  useStory,
  useToggleFavorite,
} from "../lib/queries";
import type {
  CEFRLevel,
  GrammarTip,
  StoryDetail,
  VocabularyItem,
} from "../types/api";

const STORY_TABS = ["story", "vocabulary", "grammar", "quiz", "speak"] as const;

const storyDetailSearchSchema = z.object({
  journeyId: z.coerce.number().int().positive().optional(),
  stepId: z.coerce.number().int().positive().optional(),
  tab: z.preprocess(
    (v) =>
      typeof v === "string" && (STORY_TABS as readonly string[]).includes(v)
        ? v
        : undefined,
    z.enum(STORY_TABS).optional()
  ),
});

export const Route = createFileRoute("/stories/$storyId")({
  component: StoryReadingComponent,
  loader: async ({ context, params }): Promise<StoryDetail | undefined> => {
    try {
      return await context.queryClient.ensureQueryData({
        queryFn: () => api.getStory(params.storyId),
        queryKey: queryKeys.story(params.storyId),
      });
    } catch {
      return undefined;
    }
  },
  head: ({ loaderData }) => {
    const storyData = loaderData as StoryDetail | undefined;
    return {
      meta: [
        {
          title: storyData?.title
            ? `${storyData.title} — LinguaMaxima`
            : "Story Reader — LinguaMaxima",
        },
        {
          content:
            storyData?.summary ||
            "Read interactive bilingual stories with word-synced audio and contextual vocabulary.",
          name: "description",
        },
      ],
    };
  },
  validateSearch: (search: Record<string, unknown>) => {
    const parsed = storyDetailSearchSchema.safeParse(search);
    return parsed.success ? parsed.data : {};
  },
});

const LEVEL_COLORS: Record<CEFRLevel, string> = {
  A1: "bg-emerald-500/15 text-emerald-600 dark:text-emerald-300 border-emerald-500/30",
  A2: "bg-teal-500/15 text-teal-600 dark:text-teal-300 border-teal-500/30",
  B1: "bg-amber-500/15 text-amber-600 dark:text-amber-300 border-amber-500/30",
  B2: "bg-orange-500/15 text-orange-600 dark:text-orange-300 border-orange-500/30",
  C1: "bg-purple-500/15 text-purple-600 dark:text-purple-300 border-purple-500/30",
  C2: "bg-rose-500/15 text-rose-600 dark:text-rose-300 border-rose-500/30",
};

function StoryNotFound({ onBackText }: { onBackText: string }) {
  const { t } = useTranslation();

  return (
    <div className="min-h-screen bg-background text-foreground flex items-center justify-center p-6">
      <div className="rounded-3xl border border-border bg-card p-8 text-center space-y-4 max-w-md shadow-sm">
        <h2 className="text-xl font-bold text-foreground">
          {t("story.notFoundTitle")}
        </h2>
        <p className="text-sm text-muted-foreground">
          {t("story.notFoundDesc")}
        </p>
        <Link
          to="/"
          search={{
            category: "all",
            language_scope: "pair",
            level: "all",
            search: "",
          }}
          className={buttonVariants({
            className: "gap-2 rounded-xl",
            variant: "outline",
          })}
        >
          <ArrowLeft className="size-4" />
          <span>{onBackText}</span>
        </Link>
      </div>
    </div>
  );
}

function StoryTopBar({
  storyId,
  isCompleted,
  isFavorite,
  isFavoritePending,
  isCompletePending,
  onMarkCompleted,
  onToggleFavorite,
}: {
  storyId: number;
  isCompleted: boolean;
  isFavorite: boolean;
  isFavoritePending: boolean;
  isCompletePending: boolean;
  onMarkCompleted: () => void;
  onToggleFavorite: (id: number) => void;
}) {
  const { t } = useTranslation();

  return (
    <div className="flex items-center justify-between gap-4">
      <Link
        to="/"
        search={{
          category: "all",
          language_scope: "pair",
          level: "all",
          search: "",
        }}
        className="inline-flex items-center gap-2 text-xs font-semibold text-muted-foreground hover:text-foreground transition-colors"
      >
        <ArrowLeft className="size-4" />
        <span>{t("story.backToStories")}</span>
      </Link>

      <div className="flex items-center gap-2">
        <Button
          type="button"
          variant="outline"
          size="sm"
          onClick={onMarkCompleted}
          disabled={isCompleted || isCompletePending}
          className={`gap-1.5 border-border text-xs font-semibold rounded-xl h-9 px-3 transition-colors ${
            isCompleted
              ? "text-emerald-600 dark:text-emerald-400 bg-emerald-500/10 border-emerald-500/30 cursor-default"
              : "text-muted-foreground hover:text-foreground cursor-pointer"
          }`}
        >
          <CheckCircle2 className="size-3.5" />
          <span>
            {isCompleted ? t("story.markedCompleted") : t("story.markAsRead")}
          </span>
        </Button>

        <Button
          type="button"
          variant="outline"
          size="sm"
          onClick={() => onToggleFavorite(storyId)}
          disabled={isFavoritePending}
          className={`gap-1.5 border-border text-xs font-semibold rounded-xl h-9 px-3 transition-colors ${
            isFavorite
              ? "text-rose-600 dark:text-rose-400 bg-rose-500/10 border-rose-500/30 hover:bg-rose-500/20"
              : "text-muted-foreground hover:text-foreground"
          } ${isFavoritePending ? "opacity-70" : ""}`}
        >
          <Heart
            className={`size-3.5 transition-transform active:scale-125 ${
              isFavorite ? "fill-rose-400" : ""
            }`}
          />
          <span>{isFavorite ? t("story.favorited") : t("story.favorite")}</span>
        </Button>
      </div>
    </div>
  );
}

function StoryReadingToolbar({
  fontSize,
  onToggleFontSize,
  onToggleParallel,
  showParallelTranslation,
}: {
  fontSize: "normal" | "large";
  onToggleFontSize: () => void;
  onToggleParallel: () => void;
  showParallelTranslation: boolean;
}) {
  const { t } = useTranslation();
  return (
    <div className="flex items-center gap-2 w-full sm:w-auto">
      <Button
        type="button"
        variant="outline"
        size="sm"
        onClick={onToggleFontSize}
        aria-pressed={fontSize === "large"}
        aria-label="Toggle reading font size"
        className={`gap-1.5 text-xs font-semibold rounded-xl h-9 px-3 border-border transition-colors cursor-pointer shrink-0 ${
          fontSize === "large"
            ? "bg-sky-500/15 border-sky-500/40 text-sky-600 dark:text-sky-300"
            : "bg-card text-muted-foreground hover:text-foreground"
        }`}
      >
        <Type className="size-3.5" />
        <span>{fontSize === "large" ? "A+" : "A"}</span>
      </Button>
      <Button
        type="button"
        variant="outline"
        size="sm"
        onClick={onToggleParallel}
        className={`text-xs font-semibold rounded-xl h-9 px-3.5 border-border transition-colors flex-1 sm:flex-initial justify-center cursor-pointer shrink-0 ${
          showParallelTranslation
            ? "bg-sky-500/15 border-sky-500/40 text-sky-600 dark:text-sky-300"
            : "bg-card text-muted-foreground hover:text-foreground"
        }`}
      >
        {showParallelTranslation
          ? t("story.hideParallelTranslation")
          : t("story.showParallelTranslation")}
      </Button>
    </div>
  );
}

interface StoryJourneyBannerProps {
  backLabel: string;
  completeLabel: string;
  isPending: boolean;
  journeyId: number;
  onComplete: () => void;
  stepId?: number;
}

function StoryJourneyBanner({
  backLabel,
  completeLabel,
  isPending,
  journeyId,
  onComplete,
  stepId,
}: StoryJourneyBannerProps) {
  return (
    <div className="rounded-2xl border border-sky-500/30 bg-sky-500/10 px-4 py-3 flex flex-wrap items-center justify-between gap-3">
      <Link
        to="/journeys/$journeyId"
        params={{ journeyId: String(journeyId) }}
        search={stepId ? { stepId } : {}}
        className="inline-flex items-center gap-2 text-xs font-semibold text-sky-300 hover:text-white transition-colors"
      >
        <ArrowLeft className="size-4" />
        <span>{backLabel}</span>
      </Link>

      {stepId && (
        <Button
          type="button"
          size="sm"
          onClick={onComplete}
          disabled={isPending}
          className="bg-emerald-500 hover:bg-emerald-600 text-white text-xs font-semibold gap-1.5 cursor-pointer"
        >
          <Check className="size-3.5" />
          <span>{isPending ? "Saving..." : completeLabel}</span>
        </Button>
      )}
    </div>
  );
}

function StoryReaderSkeleton() {
  return (
    <div className="min-h-screen bg-background text-foreground">
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-8 space-y-6">
        <Skeleton className="h-6 w-32 rounded" />
        <Skeleton className="h-48 rounded-3xl" />
        <Skeleton className="h-96 rounded-3xl" />
      </div>
    </div>
  );
}

function StoryReadingComponent() {
  const { storyId } = Route.useParams();
  const navigate = Route.useNavigate();
  const searchParams = Route.useSearch();
  const activeTab = searchParams.tab ?? "story";
  const { journeyId, stepId } = searchParams;
  const { t } = useTranslation();

  const { data: story, isLoading, error } = useStory(storyId);
  const toggleFavorite = useToggleFavorite();
  const markCompleted = useMarkStoryCompleted(Number(storyId));
  const saveFlashcard = useSaveFlashcard();
  const completeJourneyStep = useCompleteJourneyStep();

  const [showParallelTranslation, setShowParallelTranslation] = useState(false);
  const [fontSize, setFontSize] = useState<"normal" | "large">("normal");
  const [currentTime, setCurrentTime] = useState(0);
  const [duration, setDuration] = useState(0);
  const [isPlaying, setIsPlaying] = useState(false);
  const audioPlayerRef = useRef<AudioPlayerHandle | null>(null);

  const {
    activeParagraphIndex,
    activeWordIndex,
    highlightWords,
    setHighlightWords,
    highlightStoryItem,
    setHighlightStoryItem,
    getParagraphStartTime,
    getWordStartTime,
  } = useStoryAudioSync({
    content: story?.content ?? "",
    currentTime,
    duration,
    isPlaying,
  });

  const handleTimeUpdate = useCallback((nextTime: number) => {
    // Quantize updates to 100ms buckets so continuous audio events don't flood React renders
    const bucket = Math.round(nextTime * 10) / 10;
    setCurrentTime((prev) => (prev === bucket ? prev : bucket));
  }, []);

  const handleWordClick = useCallback(
    (pIdx: number, wIdx: number) => {
      const startTime = getWordStartTime(pIdx, wIdx);
      audioPlayerRef.current?.seekTo(startTime, true);
    },
    [getWordStartTime]
  );

  const handleStoryItemClick = useCallback(
    (pIdx: number) => {
      const startTime = getParagraphStartTime(pIdx);
      audioPlayerRef.current?.seekTo(startTime, true);
    },
    [getParagraphStartTime]
  );

  const handleTabChange = (tab: string) => {
    navigate({
      search: (prev) => ({
        ...prev,
        tab: tab as "story" | "vocabulary" | "grammar" | "quiz" | "speak",
      }),
    });
  };

  const handleCompleteJourneyLesson = async () => {
    if (!journeyId || !stepId) {
      return;
    }
    try {
      await completeJourneyStep.mutateAsync({ journeyId, stepId });
      navigate({
        params: { journeyId: String(journeyId) },
        search: { stepId },
        to: "/journeys/$journeyId",
      });
    } catch {
      // Keep user on story if completion fails
    }
  };

  if (isLoading) {
    return <StoryReaderSkeleton />;
  }

  if (error || !story) {
    return <StoryNotFound onBackText={t("story.backToStories")} />;
  }

  const handleSaveVocab = (vocabId: number) => {
    saveFlashcard.mutate(vocabId);
  };

  const savingVocabId = saveFlashcard.isPending
    ? saveFlashcard.variables
    : null;
  const isFavoritePending =
    toggleFavorite.isPending && toggleFavorite.variables === story.id;

  return (
    <div className="min-h-screen bg-background text-foreground">
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-6 sm:py-8 space-y-6">
        {journeyId && (
          <StoryJourneyBanner
            journeyId={journeyId}
            stepId={stepId}
            backLabel={t("journeys.backToTree")}
            completeLabel={t("journeys.completeStepBtn")}
            isPending={completeJourneyStep.isPending}
            onComplete={handleCompleteJourneyLesson}
          />
        )}

        {/* Top Bar with Back Link and Actions */}
        <StoryTopBar
          storyId={story.id}
          isCompleted={story.is_completed}
          isFavorite={story.is_favorite}
          isFavoritePending={isFavoritePending}
          isCompletePending={markCompleted.isPending}
          onMarkCompleted={() => markCompleted.mutate()}
          onToggleFavorite={(id) => toggleFavorite.mutate(id)}
        />

        {/* Story Header Banner with Integrated Audio Player */}
        <StoryHeaderBanner
          story={story}
          audioPlayerRef={audioPlayerRef}
          onTimeUpdate={handleTimeUpdate}
          onDurationChange={setDuration}
          onPlayStateChange={setIsPlaying}
          highlightWords={highlightWords}
          onToggleHighlightWords={() => setHighlightWords(!highlightWords)}
          highlightStoryItem={highlightStoryItem}
          onToggleHighlightStoryItem={() =>
            setHighlightStoryItem(!highlightStoryItem)
          }
        />

        {/* Main Content Tabs */}
        <Tabs
          value={activeTab}
          onValueChange={handleTabChange}
          className="space-y-6"
        >
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 sm:gap-4 border-b border-border pb-3">
            <div className="overflow-x-auto max-w-full -mx-4 px-4 sm:mx-0 sm:px-0 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden min-w-0">
              <TabsList className="bg-card border border-border p-1 rounded-2xl h-auto min-h-10 w-max sm:w-auto flex-nowrap shrink-0">
                <TabsTrigger
                  value="story"
                  className="gap-2 text-xs font-semibold px-3.5 sm:px-4 py-2 rounded-xl shrink-0 whitespace-nowrap cursor-pointer"
                >
                  <BookOpen className="size-4 shrink-0" />
                  <span>{t("story.tabStory")}</span>
                </TabsTrigger>
                <TabsTrigger
                  value="vocabulary"
                  className="gap-2 text-xs font-semibold px-3.5 sm:px-4 py-2 rounded-xl shrink-0 whitespace-nowrap cursor-pointer"
                >
                  <Layers className="size-4 shrink-0" />
                  <span>
                    {t("story.tabVocabulary", {
                      count: story.vocabulary.length,
                    })}
                  </span>
                </TabsTrigger>
                <TabsTrigger
                  value="grammar"
                  className="gap-2 text-xs font-semibold px-3.5 sm:px-4 py-2 rounded-xl shrink-0 whitespace-nowrap cursor-pointer"
                >
                  <GraduationCap className="size-4 shrink-0" />
                  <span>
                    {t("story.tabGrammar", {
                      count: story.grammar_tips.length,
                    })}
                  </span>
                </TabsTrigger>
                <TabsTrigger
                  value="quiz"
                  className="gap-2 text-xs font-semibold px-3.5 sm:px-4 py-2 rounded-xl shrink-0 whitespace-nowrap cursor-pointer"
                >
                  <HelpCircle className="size-4 shrink-0" />
                  <span>
                    {t("story.tabQuiz", { count: story.quizzes.length })}
                  </span>
                </TabsTrigger>
                <TabsTrigger
                  value="speak"
                  className="gap-2 text-xs font-semibold px-3.5 sm:px-4 py-2 rounded-xl shrink-0 whitespace-nowrap cursor-pointer"
                >
                  <Mic className="size-4 shrink-0" />
                  <span>{t("story.tabSpeak")}</span>
                </TabsTrigger>
              </TabsList>
            </div>

            {activeTab === "story" && (
              <StoryReadingToolbar
                fontSize={fontSize}
                onToggleFontSize={() =>
                  setFontSize((prev) =>
                    prev === "normal" ? "large" : "normal"
                  )
                }
                onToggleParallel={() =>
                  setShowParallelTranslation(!showParallelTranslation)
                }
                showParallelTranslation={showParallelTranslation}
              />
            )}
          </div>

          {/* TAB 1: STORY READING */}
          <TabsContent value="story" className="space-y-6 outline-none">
            {/* Resolved gray-on-color contrast banner */}
            <div className="text-xs font-medium text-sky-700 dark:text-sky-200 bg-sky-500/10 border border-sky-500/30 px-4 py-3 rounded-2xl flex items-center gap-2.5 shadow-sm">
              <Sparkles className="size-4 text-sky-600 dark:text-sky-400 shrink-0" />
              <span>{t("story.tapTip")}</span>
            </div>

            <InteractiveStoryText
              content={story.content}
              contentTranslated={story.content_translated}
              vocabulary={story.vocabulary}
              originLanguageName={story.language_pair?.origin_language.name}
              targetLanguageCode={getStoryTargetLanguageCode(story)}
              showTranslation={showParallelTranslation}
              activeParagraphIndex={activeParagraphIndex}
              activeWordIndex={activeWordIndex}
              highlightWords={highlightWords}
              highlightStoryItem={highlightStoryItem}
              isPlaying={isPlaying}
              textSizeClass={
                fontSize === "large"
                  ? "text-xl sm:text-2xl"
                  : "text-lg sm:text-xl"
              }
              onWordClick={handleWordClick}
              onStoryItemClick={handleStoryItemClick}
            />

            <div className="flex justify-end pt-2">
              <Button
                type="button"
                variant="outline"
                onClick={() => markCompleted.mutate()}
                disabled={story.is_completed || markCompleted.isPending}
                className={`gap-2 rounded-xl h-10 px-5 text-xs font-semibold ${
                  story.is_completed
                    ? "bg-emerald-500/10 border-emerald-500/30 text-emerald-600 dark:text-emerald-300 cursor-default"
                    : "border-border bg-card text-foreground hover:bg-accent cursor-pointer"
                }`}
              >
                <CheckCircle2 className="size-4" />
                <span>
                  {story.is_completed
                    ? t("story.markedCompleted")
                    : t("story.markAsRead")}
                </span>
              </Button>
            </div>
          </TabsContent>

          {/* TAB 2: VOCABULARY LIST */}
          <StoryVocabularyTab
            vocabulary={story.vocabulary}
            targetLanguageCode={
              story.language_pair?.target_language.code || "de"
            }
            onSaveVocab={handleSaveVocab}
            savingVocabId={savingVocabId}
          />

          {/* TAB 3: GRAMMAR TIPS */}
          <StoryGrammarTab grammarTips={story.grammar_tips} />

          {/* TAB 4: COMPREHENSION QUIZ */}
          <TabsContent value="quiz" className="outline-none">
            <QuizSection
              key={story.id}
              storyId={story.id}
              quizzes={story.quizzes}
            />
          </TabsContent>

          {/* TAB 5: SPEAKING PRACTICE */}
          <StorySpeakTab story={story} />
        </Tabs>
      </div>
    </div>
  );
}

const StoryHeaderBanner = memo(
  ({
    story,
    audioPlayerRef,
    onTimeUpdate,
    onDurationChange,
    onPlayStateChange,
    highlightWords,
    onToggleHighlightWords,
    highlightStoryItem,
    onToggleHighlightStoryItem,
  }: {
    story: StoryDetail;
    audioPlayerRef?: React.Ref<AudioPlayerHandle>;
    onTimeUpdate?: (currentTime: number) => void;
    onDurationChange?: (duration: number) => void;
    onPlayStateChange?: (isPlaying: boolean) => void;
    highlightWords?: boolean;
    onToggleHighlightWords?: () => void;
    highlightStoryItem?: boolean;
    onToggleHighlightStoryItem?: () => void;
  }) => {
    const { t, tCategory } = useTranslation();
    const levelColorClass = LEVEL_COLORS[story.cefr_level] || LEVEL_COLORS.A1;

    return (
      <header className="p-6 sm:p-8 rounded-3xl bg-card/80 border border-border space-y-4 shadow-lg">
        <div className="flex items-center gap-2 flex-wrap">
          <span
            className={`px-2.5 py-0.5 text-xs font-bold rounded-md border ${levelColorClass}`}
          >
            {t("story.levelBadge", { level: story.cefr_level })}
          </span>
          {story.language_pair && (
            <span className="px-2.5 py-0.5 text-xs font-bold rounded-md border border-sky-500/30 bg-sky-500/10 text-sky-600 dark:text-sky-300">
              {story.language_pair.target_language.name} ←{" "}
              {story.language_pair.origin_language.name}
            </span>
          )}
          {story.category && (
            <span className="px-2.5 py-0.5 text-xs font-semibold rounded-md border border-border bg-muted text-muted-foreground">
              {tCategory(story.category.slug)}
            </span>
          )}
          <span className="text-xs text-muted-foreground font-medium ml-auto">
            {t("story.readingStats", {
              minutes: story.estimated_reading_minutes,
              words: story.word_count,
            })}
          </span>
        </div>

        <div>
          <h1 className="text-2xl sm:text-3xl font-extrabold text-foreground tracking-tight">
            {story.title}
          </h1>
          {story.title_translated && (
            <p className="text-sm sm:text-base text-muted-foreground font-medium mt-1">
              {story.title_translated}
            </p>
          )}
        </div>

        {story.summary && (
          <p className="text-xs sm:text-sm text-muted-foreground leading-relaxed border-t border-border pt-3 italic">
            <span className="font-semibold text-foreground not-italic">
              {t("story.summaryLabel")}{" "}
            </span>
            {story.summary}
          </p>
        )}

        {/* Audio Player */}
        {(story.audio_url || story.content) && (
          <div className="pt-2">
            <AudioPlayer
              ref={audioPlayerRef}
              audioUrl={story.audio_url}
              storyContent={story.content}
              targetLanguage={story.language_pair?.target_language.code || "de"}
              storyTitle={story.title}
              onTimeUpdate={onTimeUpdate}
              onDurationChange={onDurationChange}
              onPlayStateChange={onPlayStateChange}
              highlightWords={highlightWords}
              onToggleHighlightWords={onToggleHighlightWords}
              highlightStoryItem={highlightStoryItem}
              onToggleHighlightStoryItem={onToggleHighlightStoryItem}
            />
          </div>
        )}
      </header>
    );
  }
);
StoryHeaderBanner.displayName = "StoryHeaderBanner";

const StoryVocabularyTab = memo(
  ({
    vocabulary,
    targetLanguageCode = "de",
    onSaveVocab,
    savingVocabId,
  }: {
    vocabulary: VocabularyItem[];
    targetLanguageCode?: string;
    onSaveVocab: (vocabId: number) => void;
    savingVocabId: number | null;
  }) => {
    const { t } = useTranslation();
    const [playingWord, setPlayingWord] = useState<string | null>(null);
    const cancelAudioRef = useRef<(() => void) | null>(null);

    const playWord = useCallback(
      async (url?: string | null, word?: string) => {
        if (cancelAudioRef.current) {
          cancelAudioRef.current();
        }

        if (word) {
          setPlayingWord(word);
        }

        const cleanup = await playPronunciationAudio({
          url,
          word,
          languageCode: targetLanguageCode,
          onStart: () => {
            if (word) {
              setPlayingWord(word);
            }
          },
          onEnd: () => setPlayingWord(null),
          onError: () => setPlayingWord(null),
          t,
        });
        cancelAudioRef.current = cleanup;
      },
      [targetLanguageCode, t]
    );

    useEffect(
      () => () => {
        if (cancelAudioRef.current) {
          cancelAudioRef.current();
        }
      },
      []
    );

    return (
      <TabsContent value="vocabulary" className="space-y-4 outline-none">
        <h2 className="sr-only">
          {t("story.tabVocabulary", { count: vocabulary.length })}
        </h2>
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          {vocabulary.map((vocab) => (
            <div
              key={vocab.id}
              className="p-5 rounded-2xl bg-card border border-border flex flex-col justify-between gap-3 hover:border-primary/40 transition-colors shadow-sm"
            >
              <div className="space-y-2">
                <div className="flex items-center justify-between">
                  <div className="flex items-center gap-2 flex-wrap">
                    <h3 className="text-lg font-bold text-foreground">
                      {vocab.word}
                    </h3>
                    {vocab.gender && (
                      <span
                        className={`px-2 py-0.5 text-xs font-bold rounded-md border ${
                          GENDER_BADGE_STYLE[vocab.gender.toLowerCase()] ||
                          "bg-muted text-muted-foreground border-border"
                        }`}
                      >
                        {vocab.gender}
                      </span>
                    )}
                    <Button
                      type="button"
                      variant="ghost"
                      size="sm"
                      aria-label={t("flashcards.playPronunciation")}
                      title={t("flashcards.playPronunciation")}
                      onClick={() =>
                        playWord(vocab.pronunciation_url, vocab.word)
                      }
                      className={`size-7 p-0 rounded-full text-muted-foreground hover:text-primary hover:bg-accent cursor-pointer ${
                        playingWord === vocab.word
                          ? "text-primary bg-primary/10"
                          : ""
                      }`}
                    >
                      <Volume2 className="size-3.5" />
                    </Button>
                  </div>
                  {vocab.part_of_speech && (
                    <span className="text-xs uppercase font-bold text-muted-foreground tracking-wider">
                      {vocab.part_of_speech}
                    </span>
                  )}
                </div>

                <p className="text-sm font-semibold text-primary">
                  {vocab.translation}
                </p>

                {vocab.example_sentence && (
                  <div className="text-xs bg-muted/60 p-3 rounded-xl border border-border space-y-0.5 mt-2">
                    <p className="text-foreground italic font-medium">
                      &ldquo;{vocab.example_sentence}&rdquo;
                    </p>
                    {vocab.example_translation && (
                      <p className="text-muted-foreground">
                        {vocab.example_translation}
                      </p>
                    )}
                  </div>
                )}
              </div>

              <Button
                size="sm"
                onClick={() => onSaveVocab(vocab.id)}
                disabled={
                  vocab.is_saved_as_flashcard || savingVocabId === vocab.id
                }
                className={`w-full text-xs font-semibold gap-1.5 h-10 rounded-xl mt-1 cursor-pointer ${
                  vocab.is_saved_as_flashcard
                    ? "bg-emerald-500/15 text-emerald-600 dark:text-emerald-400 border border-emerald-500/30"
                    : "bg-muted hover:bg-accent text-foreground"
                }`}
              >
                {vocab.is_saved_as_flashcard ? (
                  <>
                    <Check className="size-4" />
                    <span>{t("story.savedInDeck")}</span>
                  </>
                ) : (
                  <>
                    <Bookmark className="size-4" />
                    <span>{t("story.saveFlashcard")}</span>
                  </>
                )}
              </Button>
            </div>
          ))}
        </div>
      </TabsContent>
    );
  }
);
StoryVocabularyTab.displayName = "StoryVocabularyTab";

const StoryGrammarTab = memo(
  ({ grammarTips }: { grammarTips: GrammarTip[] }) => {
    const { t } = useTranslation();

    return (
      <TabsContent value="grammar" className="space-y-4 outline-none">
        <h2 className="sr-only">
          {t("story.tabGrammar", { count: grammarTips.length })}
        </h2>
        <div className="grid gap-4">
          {grammarTips.map((tip, idx) => (
            <div
              key={tip.id || idx}
              className="p-5 sm:p-6 rounded-3xl bg-card border border-border space-y-3 shadow-sm"
            >
              <div className="flex items-center gap-2 text-primary">
                <GraduationCap className="size-5" />
                <h3 className="text-base sm:text-lg font-bold text-foreground">
                  {tip.title}
                </h3>
              </div>

              <p className="text-sm text-muted-foreground leading-relaxed">
                {tip.explanation}
              </p>

              {tip.example && (
                <div className="p-4 rounded-2xl bg-muted/60 border border-border space-y-1.5">
                  <span className="text-xs uppercase font-bold tracking-wider text-primary block">
                    {t("story.grammarExampleLabel")}
                  </span>
                  <p className="text-sm font-semibold text-foreground italic">
                    {tip.example}
                  </p>
                  {tip.example_translation && (
                    <p className="text-xs text-muted-foreground">
                      {tip.example_translation}
                    </p>
                  )}
                </div>
              )}
            </div>
          ))}
        </div>
      </TabsContent>
    );
  }
);
StoryGrammarTab.displayName = "StoryGrammarTab";

function getStoryTargetLanguageCode(story: StoryDetail): string {
  return story.language_pair?.target_language.code || "de";
}

const StorySpeakTab = memo(({ story }: { story: StoryDetail }) => (
  <TabsContent value="speak" className="outline-none">
    <SpeakingPracticePanel
      prepareRequest={{
        cefr_level: story.cefr_level,
        origin_language_code: story.language_pair?.origin_language.code ?? "id",
        source_type: "story",
        story_id: story.id,
        target_language_code: story.language_pair?.target_language.code ?? "de",
      }}
    />
  </TabsContent>
));
StorySpeakTab.displayName = "StorySpeakTab";
