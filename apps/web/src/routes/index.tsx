import { Button, buttonVariants } from "@linguamaxima/ui/components/button";
import { Input } from "@linguamaxima/ui/components/input";
import { Skeleton } from "@linguamaxima/ui/components/skeleton";
import { cn } from "@linguamaxima/ui/lib/utils";
import { Link, createFileRoute } from "@tanstack/react-router";
import {
  AlertCircle,
  ArrowRight,
  BookOpen,
  Compass,
  Flame,
  Globe,
  Layers,
  Loader2,
  Mic,
  RotateCcw,
  Search,
  Sparkles,
  X,
} from "lucide-react";
import { useEffect, useMemo, useState } from "react";
import { z } from "zod";

import { useGlobalModals } from "../components/global-modals";
import { StoryCard } from "../components/story-card";
import { api } from "../lib/api";
import { useTranslation } from "../lib/i18n";
import { useLanguagePair } from "../lib/language-context";
import {
  queryKeys,
  useCategories,
  useInfiniteStories,
  useJourneys,
  useProgress,
} from "../lib/queries";
import type { StoryListItem } from "../types/api";

const CEFR_TABS = ["all", "A1", "A2", "B1", "B2", "C1", "C2"] as const;

const storiesSearchSchema = z.object({
  category: z.string().optional(),
  include_journey_stories: z.coerce.boolean().optional(),
  language_scope: z.preprocess(
    (v) => (v === "pair" || v === "all" ? v : undefined),
    z.enum(["pair", "all"]).optional()
  ),
  level: z.preprocess(
    (v) =>
      typeof v === "string" && (CEFR_TABS as readonly string[]).includes(v)
        ? v
        : undefined,
    z.enum(CEFR_TABS).optional()
  ),
  search: z.string().optional(),
});

export const Route = createFileRoute("/")({
  component: HomeComponent,
  head: () => ({
    meta: [
      {
        title:
          "LinguaMaxima — Graded Bilingual Stories & Interactive Vocabulary",
      },
      {
        content:
          "Read CEFR-graded bilingual stories with synchronized audio, instant dictionary lookups, and spaced-repetition flashcards.",
        name: "description",
      },
    ],
  }),
  loader: async ({ context }) => {
    try {
      await context.queryClient.ensureQueryData({
        queryFn: () => api.getCategories(),
        queryKey: queryKeys.categories,
      });
    } catch {
      // Allow client hydration to retry when SSR API is unavailable
    }
  },
  validateSearch: (search: Record<string, unknown>) => {
    const parsed = storiesSearchSchema.safeParse(search);
    return parsed.success ? parsed.data : {};
  },
});

function ActiveJourneyBanner({
  journeys,
  continueLabel,
}: {
  journeys: ReturnType<typeof useJourneys>["data"];
  continueLabel: string;
}) {
  const topJourney = journeys?.[0];
  if (!topJourney) {
    return null;
  }

  return (
    <div className="rounded-2xl border border-emerald-500/25 bg-gradient-to-r from-emerald-500/10 via-card to-card px-4 py-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
      <div className="flex items-center gap-3 min-w-0">
        <div className="size-9 rounded-xl bg-emerald-500/15 border border-emerald-500/30 text-emerald-600 dark:text-emerald-300 flex items-center justify-center shrink-0">
          <Compass className="size-4" />
        </div>
        <div className="min-w-0">
          <div className="flex items-center gap-2 text-xs font-bold text-foreground truncate">
            <span>{topJourney.title}</span>
            <span className="px-1.5 py-0.5 rounded bg-muted text-foreground/80 text-[10px]">
              {topJourney.cefr_level} ·{" "}
              {Math.round(topJourney.progress_percentage)}%
            </span>
          </div>
          {topJourney.next_step_title && (
            <p className="text-[11px] text-muted-foreground truncate">
              Next up: {topJourney.next_step_title}
            </p>
          )}
        </div>
      </div>

      <div className="flex items-center gap-2 shrink-0">
        <Link
          to="/journeys"
          className="text-xs font-semibold text-muted-foreground hover:text-foreground px-2.5 py-1.5 transition-colors"
        >
          All Journeys ({journeys.length})
        </Link>
        <Link
          to="/journeys/$journeyId"
          params={{ journeyId: String(topJourney.id) }}
          className={cn(
            buttonVariants({ size: "sm" }),
            "bg-emerald-500 hover:bg-emerald-600 text-white text-xs font-semibold gap-1.5"
          )}
        >
          <span>{continueLabel}</span>
          <ArrowRight className="size-3.5" />
        </Link>
      </div>
    </div>
  );
}

function dedupeStoryPages(
  pages: { items: StoryListItem[] }[] | undefined
): StoryListItem[] {
  if (!pages) {
    return [];
  }
  const seen = new Set<number>();
  const list: StoryListItem[] = [];
  for (const page of pages) {
    for (const item of page.items) {
      if (!seen.has(item.id)) {
        seen.add(item.id);
        list.push(item);
      }
    }
  }
  return list;
}

function HomeCategoryRow({
  categories,
  selectedCategory,
  onSelectCategory,
  includeJourneyStories,
  onToggleIncludeJourneyStories,
}: {
  categories: ReturnType<typeof useCategories>["data"];
  selectedCategory: string;
  onSelectCategory: (catSlug: string) => void;
  includeJourneyStories: boolean;
  onToggleIncludeJourneyStories: () => void;
}) {
  const { t, tCategory } = useTranslation();

  return (
    <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
      <div className="overflow-x-auto max-w-full -mx-4 px-4 sm:mx-0 sm:px-0 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
        <div className="flex items-center gap-2 text-xs w-max sm:w-auto pb-1 sm:pb-0">
          <button
            type="button"
            onClick={() => onSelectCategory("all")}
            className={`px-3.5 py-1.5 rounded-full font-medium transition-colors shrink-0 whitespace-nowrap cursor-pointer ${
              selectedCategory === "all"
                ? "bg-foreground text-background font-semibold"
                : "bg-card text-muted-foreground hover:text-foreground hover:bg-muted border border-border"
            }`}
          >
            {t("home.allCategories")}
          </button>
          {categories?.map((cat) => (
            <button
              key={cat.slug}
              type="button"
              onClick={() => onSelectCategory(cat.slug)}
              className={`px-3.5 py-1.5 rounded-full font-medium transition-colors shrink-0 whitespace-nowrap cursor-pointer ${
                selectedCategory === cat.slug
                  ? "bg-foreground text-background font-semibold"
                  : "bg-card text-muted-foreground hover:text-foreground hover:bg-muted border border-border"
              }`}
            >
              {tCategory(cat.slug)}
            </button>
          ))}
        </div>
      </div>

      <button
        type="button"
        onClick={onToggleIncludeJourneyStories}
        className={`px-3 py-1.5 rounded-full text-xs font-medium border transition-colors shrink-0 whitespace-nowrap cursor-pointer flex items-center gap-1.5 ${
          includeJourneyStories
            ? "bg-sky-500/15 border-sky-500/40 text-sky-600 dark:text-sky-300"
            : "bg-card border-border text-muted-foreground hover:text-foreground"
        }`}
      >
        <Compass className="size-3.5" />
        <span>{t("journeys.includeJourneyStories")}</span>
      </button>
    </div>
  );
}

function HomeComponent() {
  const navigate = Route.useNavigate();
  const searchParams = Route.useSearch();
  const selectedLevel = searchParams.level ?? "all";
  const selectedCategory = searchParams.category ?? "all";
  const searchParam = searchParams.search ?? "";
  const languageScope = searchParams.language_scope ?? "pair";
  const includeJourneyStories = searchParams.include_journey_stories ?? false;

  const { t } = useTranslation();
  const { openGenerateStory, openLanguagePair, openLearningJourney } =
    useGlobalModals();
  const { getLanguageFlag, originLanguage, targetLanguage } = useLanguagePair();
  const [searchInput, setSearchInput] = useState(searchParam);

  useEffect(() => {
    setSearchInput(searchParam);
  }, [searchParam]);

  useEffect(() => {
    const timer = setTimeout(() => {
      if (searchInput !== searchParam) {
        navigate({
          replace: true,
          search: (prev) => ({
            ...prev,
            search: searchInput.trim() || undefined,
          }),
        });
      }
    }, 300);
    return () => clearTimeout(timer);
  }, [searchInput, searchParam, navigate]);

  const { data: categories } = useCategories();
  const { data: progress } = useProgress({
    origin_language_code: originLanguage.code,
    target_language_code: targetLanguage.code,
  });
  const { data: activeJourneys } = useJourneys({ sort_by: "recent" });
  const {
    data: infiniteStories,
    fetchNextPage,
    hasNextPage,
    isError,
    isFetchingNextPage,
    isLoading,
    refetch,
  } = useInfiniteStories({
    category_slug: selectedCategory !== "all" ? selectedCategory : undefined,
    cefr_level: selectedLevel !== "all" ? selectedLevel : undefined,
    include_journey_stories: includeJourneyStories,
    limit: 12,
    origin_language_code:
      languageScope === "pair" ? originLanguage.code : undefined,
    search: searchParam.trim() || undefined,
    target_language_code:
      languageScope === "pair" ? targetLanguage.code : undefined,
  });

  const stories = useMemo(
    () => dedupeStoryPages(infiniteStories?.pages),
    [infiniteStories]
  );

  const totalStories = infiniteStories?.pages[0]?.total ?? stories.length;

  const handleSelectLevel = (lvl: (typeof CEFR_TABS)[number]) => {
    navigate({
      replace: true,
      search: (prev) => ({
        ...prev,
        level: lvl,
      }),
    });
  };

  const handleSelectCategory = (catSlug: string) => {
    navigate({
      replace: true,
      search: (prev) => ({
        ...prev,
        category: catSlug,
      }),
    });
  };

  const handleToggleScope = (scope: "pair" | "all") => {
    navigate({
      replace: true,
      search: (prev) => ({
        ...prev,
        language_scope: scope,
      }),
    });
  };

  const handleToggleIncludeJourneyStories = () => {
    navigate({
      replace: true,
      search: (prev) => ({
        ...prev,
        include_journey_stories: !includeJourneyStories,
      }),
    });
  };

  const handleClearSearch = () => {
    setSearchInput("");
    navigate({
      replace: true,
      search: (prev) => ({
        ...prev,
        search: "",
      }),
    });
  };

  const renderStoriesContent = () => {
    if (isLoading) {
      return (
        <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 gap-6">
          {Array.from({ length: 6 }).map((_, i) => (
            <Skeleton key={i} className="h-72 rounded-xl" />
          ))}
        </div>
      );
    }

    if (isError) {
      return (
        <div className="text-center py-16 px-4 rounded-2xl bg-card/50 border border-border space-y-4 max-w-md mx-auto">
          <div className="size-12 rounded-full bg-rose-500/10 text-rose-600 dark:text-rose-400 flex items-center justify-center mx-auto">
            <AlertCircle className="size-6" />
          </div>
          <div className="space-y-1">
            <h3 className="text-lg font-bold text-foreground">
              {t("common.failedLoad", { item: t("common.stories") })}
            </h3>
            <p className="text-xs text-muted-foreground">
              {t("common.networkError")}
            </p>
          </div>
          <Button
            onClick={() => refetch()}
            variant="outline"
            className="gap-2 text-xs cursor-pointer"
          >
            <RotateCcw className="size-3.5" />
            <span>{t("common.retry")}</span>
          </Button>
        </div>
      );
    }

    if (stories.length > 0) {
      return (
        <div className="space-y-8">
          <div className="flex items-center justify-between text-xs text-muted-foreground px-1">
            <span>
              {t("home.showingStoriesCount", {
                count: stories.length,
                total: totalStories,
              })}
            </span>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-6">
            {stories.map((story, idx) => (
              <StoryCard key={story.id} story={story} priority={idx < 3} />
            ))}
          </div>

          {hasNextPage && (
            <div className="flex justify-center pt-2">
              <Button
                type="button"
                variant="outline"
                onClick={() => fetchNextPage()}
                disabled={isFetchingNextPage}
                className="gap-2 rounded-xl h-10 px-6 text-xs font-semibold cursor-pointer"
              >
                {isFetchingNextPage && (
                  <Loader2 className="size-4 animate-spin text-sky-600 dark:text-sky-400" />
                )}
                <span>{t("home.loadMoreStories")}</span>
              </Button>
            </div>
          )}
        </div>
      );
    }

    return (
      <div className="text-center py-16 px-4 rounded-2xl bg-card/50 border border-border space-y-4 max-w-md mx-auto">
        <div className="size-12 rounded-full bg-sky-500/10 text-sky-600 dark:text-sky-400 flex items-center justify-center mx-auto">
          <Sparkles className="size-6" />
        </div>
        <div className="space-y-1">
          <h3 className="text-lg font-bold text-foreground">
            {languageScope === "pair"
              ? t("home.emptyTitlePair", { target: targetLanguage.name })
              : t("home.emptyTitleGeneric")}
          </h3>
          <p className="text-xs text-muted-foreground">
            {searchParam ||
            selectedLevel !== "all" ||
            selectedCategory !== "all"
              ? t("home.emptyDescGeneric")
              : t("home.emptyDescPair", { target: targetLanguage.name })}
          </p>
        </div>
        <div className="flex items-center justify-center gap-3 pt-2">
          {languageScope === "pair" && (
            <Button
              variant="outline"
              onClick={() => handleToggleScope("all")}
              className="text-xs cursor-pointer"
            >
              {t("home.emptyActionAll")}
            </Button>
          )}
          <Button
            type="button"
            onClick={openGenerateStory}
            className="bg-sky-500 hover:bg-sky-600 text-white gap-2 font-semibold text-xs cursor-pointer"
          >
            <Sparkles className="size-4" />
            {t("home.emptyActionGenerate", { target: targetLanguage.name })}
          </Button>
        </div>
      </div>
    );
  };

  return (
    <div className="min-h-screen bg-background text-foreground">
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-8 space-y-8">
        {/* Hero & Progress Summary Banner */}
        <div className="relative overflow-hidden rounded-3xl bg-gradient-to-r from-sky-500/10 via-card to-card border border-border p-6 sm:p-8">
          <div className="relative z-10 flex flex-col md:flex-row md:items-center justify-between gap-6">
            <div className="space-y-3.5 max-w-xl">
              {/* Active Language Badge & Switcher */}
              <div className="inline-flex items-center gap-2 px-3.5 py-1.5 rounded-full bg-sky-500/10 border border-sky-500/20 text-sky-600 dark:text-sky-400 text-xs font-semibold">
                <Sparkles className="size-3.5" />
                <span>
                  {t("home.learningBadge", {
                    origin: originLanguage.name,
                    originFlag: getLanguageFlag(originLanguage.code),
                    target: targetLanguage.name,
                    targetFlag: getLanguageFlag(targetLanguage.code),
                  })}
                </span>
                <button
                  type="button"
                  onClick={openLanguagePair}
                  className="ml-1 text-xs underline text-sky-600 dark:text-sky-300 hover:text-foreground font-medium cursor-pointer"
                >
                  {t("home.changeLanguage")}
                </button>
              </div>
              <h1 className="text-2xl sm:text-3xl font-extrabold text-foreground tracking-tight">
                {t("home.heroTitle", { target: targetLanguage.name })}
              </h1>
              <p className="text-sm text-muted-foreground leading-relaxed">
                {t("home.heroSubtitle", { origin: originLanguage.name })}
              </p>

              <div className="pt-1 flex flex-wrap items-center gap-2.5">
                <Button
                  type="button"
                  onClick={openLearningJourney}
                  className="bg-emerald-500 hover:bg-emerald-600 text-white gap-2 font-semibold text-xs shadow-md shadow-emerald-500/20 cursor-pointer"
                >
                  <Compass className="size-4" />
                  <span>{t("header.newJourney")}</span>
                </Button>
                <Button
                  type="button"
                  variant="outline"
                  onClick={openGenerateStory}
                  className="border-sky-500/40 bg-sky-500/10 hover:bg-sky-500/20 text-sky-600 dark:text-sky-300 gap-2 font-semibold text-xs cursor-pointer"
                >
                  <Sparkles className="size-4" />
                  <span>{t("generator.triggerBtn")}</span>
                </Button>
                <Link
                  to="/speak"
                  className={cn(
                    buttonVariants({ variant: "outline" }),
                    "border-indigo-500/40 bg-indigo-500/10 hover:bg-indigo-500/20 text-indigo-600 dark:text-indigo-300 gap-2 font-semibold text-xs"
                  )}
                >
                  <Mic className="size-4" />
                  <span>{t("speaking.practiceSpeakingCta")}</span>
                </Link>
              </div>
            </div>

            {/* Stat widgets */}
            {progress && (
              <div className="grid grid-cols-3 gap-2.5 sm:gap-4 bg-background/70 border border-border p-4 rounded-2xl shrink-0">
                <div className="text-center px-2">
                  <div className="flex items-center justify-center gap-1 text-sky-600 dark:text-sky-400 mb-1">
                    <BookOpen className="size-4" />
                  </div>
                  <span className="text-xl sm:text-2xl font-black text-foreground block">
                    {progress.total_stories_read}
                  </span>
                  <span className="text-xs text-muted-foreground font-medium">
                    {t("home.storiesRead")}
                  </span>
                </div>
                <div className="text-center px-2 border-x border-border">
                  <div className="flex items-center justify-center gap-1 text-amber-600 dark:text-amber-400 mb-1">
                    <Layers className="size-4" />
                  </div>
                  <span className="text-xl sm:text-2xl font-black text-foreground block">
                    {progress.total_words_learned}
                  </span>
                  <span className="text-xs text-muted-foreground font-medium">
                    {t("home.wordsSaved")}
                  </span>
                </div>
                <div className="text-center px-2">
                  <div className="flex items-center justify-center gap-1 text-orange-600 dark:text-orange-400 mb-1">
                    <Flame className="size-4 fill-orange-500 dark:fill-orange-400" />
                  </div>
                  <span className="text-xl sm:text-2xl font-black text-foreground block">
                    {t("home.streakCount", {
                      days: progress.current_streak_days,
                    })}
                  </span>
                  <span className="text-xs text-muted-foreground font-medium">
                    {t("home.dailyStreak")}
                  </span>
                </div>
              </div>
            )}
          </div>
        </div>

        {/* Filter Controls & Search */}
        <ActiveJourneyBanner
          journeys={activeJourneys}
          continueLabel={t("journeys.continueBtn")}
        />

        <div className="space-y-4">
          {/* Language Scope & CEFR Level Tabs */}
          <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
            <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-3 min-w-0">
              {/* Language Scope Switcher */}
              <div className="flex items-center bg-card p-1 rounded-xl border border-border text-xs shrink-0">
                <button
                  type="button"
                  onClick={() => handleToggleScope("pair")}
                  className={`flex-1 sm:flex-initial px-3.5 py-1.5 rounded-lg font-semibold transition-colors flex items-center justify-center gap-1.5 whitespace-nowrap cursor-pointer ${
                    languageScope === "pair"
                      ? "bg-sky-500 text-white shadow-sm"
                      : "text-muted-foreground hover:text-foreground"
                  }`}
                >
                  <span>{getLanguageFlag(targetLanguage.code)}</span>
                  <span>
                    {t("home.targetStoriesTab", {
                      target: targetLanguage.name,
                    })}
                  </span>
                </button>
                <button
                  type="button"
                  onClick={() => handleToggleScope("all")}
                  className={`flex-1 sm:flex-initial px-3.5 py-1.5 rounded-lg font-semibold transition-colors flex items-center justify-center gap-1.5 whitespace-nowrap cursor-pointer ${
                    languageScope === "all"
                      ? "bg-sky-500 text-white shadow-sm"
                      : "text-muted-foreground hover:text-foreground"
                  }`}
                >
                  <Globe className="size-3.5" />
                  <span>{t("home.allLanguages")}</span>
                </button>
              </div>

              {/* CEFR Level Tabs */}
              <div className="overflow-x-auto max-w-full -mx-4 px-4 sm:mx-0 sm:px-0 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden min-w-0">
                <div className="flex items-center gap-1.5 w-max sm:w-auto">
                  {CEFR_TABS.map((lvl) => (
                    <button
                      key={lvl}
                      type="button"
                      onClick={() => handleSelectLevel(lvl)}
                      className={`px-3.5 py-1.5 text-xs font-bold rounded-xl transition-all border shrink-0 whitespace-nowrap cursor-pointer ${
                        selectedLevel === lvl
                          ? "bg-muted border-border text-foreground shadow-sm"
                          : "bg-card border-border text-muted-foreground hover:text-foreground"
                      }`}
                    >
                      {lvl === "all" ? t("home.allLevels") : lvl}
                    </button>
                  ))}
                </div>
              </div>
            </div>

            {/* Search Bar with Clear Button */}
            <div className="relative w-full lg:w-64 shrink-0">
              <Search className="absolute left-3 top-1/2 -translate-y-1/2 size-4 text-muted-foreground pointer-events-none" />
              <Input
                type="text"
                placeholder={
                  languageScope === "pair"
                    ? t("home.searchPlaceholder", {
                        target: targetLanguage.name,
                      })
                    : `${t("common.search")}...`
                }
                value={searchInput}
                onChange={(e) => setSearchInput(e.target.value)}
                className="pl-9 pr-8 h-9 text-xs bg-card border-border rounded-xl"
              />
              {searchInput && (
                <button
                  type="button"
                  onClick={handleClearSearch}
                  aria-label="Clear search"
                  className="absolute right-2.5 top-1/2 -translate-y-1/2 text-muted-foreground hover:text-foreground p-0.5 cursor-pointer"
                >
                  <X className="size-3.5" />
                </button>
              )}
            </div>
          </div>

          {/* Category Pills & Journey Stories Filter */}
          <HomeCategoryRow
            categories={categories}
            selectedCategory={selectedCategory}
            onSelectCategory={handleSelectCategory}
            includeJourneyStories={includeJourneyStories}
            onToggleIncludeJourneyStories={handleToggleIncludeJourneyStories}
          />
        </div>

        {/* Stories Grid */}
        {renderStoriesContent()}
      </div>
    </div>
  );
}
