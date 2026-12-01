import { Button, buttonVariants } from "@linguamaxima/ui/components/button";
import { Card } from "@linguamaxima/ui/components/card";
import {
  Empty,
  EmptyContent,
  EmptyDescription,
  EmptyHeader,
  EmptyMedia,
  EmptyTitle,
} from "@linguamaxima/ui/components/empty";
import { Skeleton } from "@linguamaxima/ui/components/skeleton";
import { Tabs, TabsList, TabsTrigger } from "@linguamaxima/ui/components/tabs";
import { cn } from "@linguamaxima/ui/lib/utils";
import { createFileRoute, Link } from "@tanstack/react-router";
import {
  AlertCircle,
  ArrowRight,
  BookOpen,
  CheckCircle2,
  Flame,
  GraduationCap,
  Heart,
  Layers,
  Loader2,
  RotateCcw,
  Sparkles,
  Trophy,
} from "lucide-react";
import { useMemo } from "react";
import { z } from "zod";

import { StoryCard } from "../components/story-card";
import { useTranslation } from "../lib/i18n";
import type { TranslationKey } from "../lib/i18n";
import { useLanguagePair } from "../lib/language-context";
import { useInfiniteStories, useProgress } from "../lib/queries";
import type { StoryListItem } from "../types/api";

const CEFR_TABS = ["all", "A1", "A2", "B1", "B2", "C1", "C2"] as const;

const CEFR_DESCRIPTOR_KEYS: Record<string, TranslationKey> = {
  A1: "progress.cefrA1",
  A2: "progress.cefrA2",
  B1: "progress.cefrB1",
  B2: "progress.cefrB2",
  C1: "progress.cefrC1",
  C2: "progress.cefrC2",
};

const progressSearchSchema = z.object({
  level: z.enum(CEFR_TABS).optional().default("all"),
  tab: z
    .enum(["overview", "favorites", "completed"])
    .optional()
    .default("overview"),
});

export const Route = createFileRoute("/progress")({
  component: ProgressComponent,
  head: () => ({
    meta: [
      { title: "Learning Progress — LinguaMaxima" },
      {
        name: "description",
        content:
          "Track stories read, vocabulary saved, daily streaks, and quiz accuracy across CEFR levels.",
      },
    ],
  }),
  validateSearch: (search: Record<string, unknown>) => {
    const parsed = progressSearchSchema.safeParse(search);
    return parsed.success
      ? parsed.data
      : ({ level: "all", tab: "overview" } as const);
  },
});

function StoryGridSection({
  action,
  emptyDescription,
  emptyIcon,
  emptyTitle,
  isLoading,
  stories,
}: {
  action?: {
    label: string;
    onAction?: () => void;
    search?: {
      category: string;
      language_scope: "pair" | "all";
      level: (typeof CEFR_TABS)[number];
      search: string;
    };
    to?: "/";
  };
  emptyDescription: string;
  emptyIcon: React.ReactNode;
  emptyTitle: string;
  isLoading: boolean;
  stories: StoryListItem[];
}) {
  const handleAction = () => {
    action?.onAction?.();
  };

  if (isLoading) {
    return (
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-6">
        {Array.from({ length: 3 }).map((_, i) => (
          <Skeleton key={i} className="h-72 rounded-xl" />
        ))}
      </div>
    );
  }

  if (stories.length > 0) {
    return (
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-6">
        {stories.map((story) => (
          <StoryCard key={story.id} story={story} />
        ))}
      </div>
    );
  }

  return (
    <Empty className="rounded-2xl border border-dashed border-border bg-card/40 py-10 px-4">
      <EmptyHeader>
        <EmptyMedia
          variant="icon"
          className="size-12 rounded-xl bg-muted text-muted-foreground border border-border"
        >
          {emptyIcon}
        </EmptyMedia>
        <EmptyTitle className="text-sm font-bold text-foreground">
          {emptyTitle}
        </EmptyTitle>
        <EmptyDescription className="text-xs text-muted-foreground max-w-sm mt-1">
          {emptyDescription}
        </EmptyDescription>
      </EmptyHeader>
      {action && (
        <EmptyContent className="mt-2">
          {action.to ? (
            <Link
              to={action.to}
              search={
                action.search ?? {
                  category: "all",
                  language_scope: "pair",
                  level: "all",
                  search: "",
                }
              }
              className={cn(
                buttonVariants({ size: "sm" }),
                "gap-1.5 text-xs font-semibold text-white bg-sky-500 hover:bg-sky-600 rounded-lg shadow-sm"
              )}
            >
              <span>{action.label}</span>
              <ArrowRight className="size-3.5" />
            </Link>
          ) : (
            <button
              type="button"
              onClick={handleAction}
              className="inline-flex items-center gap-1.5 px-3.5 py-1.5 text-xs font-semibold text-foreground bg-muted hover:bg-muted/80 border border-border rounded-lg transition-colors shadow-sm cursor-pointer"
            >
              <RotateCcw className="size-3" />
              <span>{action.label}</span>
            </button>
          )}
        </EmptyContent>
      )}
    </Empty>
  );
}

function MetricsGrid({
  isError,
  isLoading,
  onRetry,
  progress,
}: {
  isError: boolean;
  isLoading: boolean;
  onRetry?: () => void;
  progress?: {
    average_quiz_score: number;
    current_streak_days: number;
    total_stories_available: number;
    total_stories_read: number;
    total_words_learned: number;
  };
}) {
  const { t } = useTranslation();

  if (isLoading) {
    return (
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        {Array.from({ length: 4 }).map((_, i) => (
          <Skeleton key={i} className="h-[88px] rounded-xl" />
        ))}
      </div>
    );
  }

  if (isError) {
    return (
      <div className="p-4 rounded-xl bg-rose-500/10 border border-rose-500/20 text-rose-600 dark:text-rose-300 flex items-center justify-between">
        <div className="flex items-center gap-2 text-xs">
          <AlertCircle className="size-4 text-rose-600 dark:text-rose-400 shrink-0" />
          <span>{t("common.error")}</span>
        </div>
        {onRetry && (
          <button
            type="button"
            onClick={onRetry}
            className="text-xs font-semibold px-3 py-1 bg-rose-500/20 hover:bg-rose-500/30 text-rose-700 dark:text-rose-200 rounded-lg transition-colors cursor-pointer"
          >
            {t("common.retry")}
          </button>
        )}
      </div>
    );
  }

  return (
    <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
      <Card className="bg-card/80 border-border p-4 sm:p-5 rounded-xl hover:border-ring/50 transition-colors">
        <div className="flex items-center gap-3">
          <div className="size-10 rounded-xl bg-sky-500/10 border border-sky-500/20 text-sky-600 dark:text-sky-400 flex items-center justify-center shrink-0">
            <BookOpen className="size-5" />
          </div>
          <div className="min-w-0">
            <span className="text-xs text-muted-foreground font-medium block truncate">
              {t("progress.storiesRead")}
            </span>
            <span className="text-2xl font-black text-foreground">
              {progress?.total_stories_read || 0}
              <span className="text-xs text-muted-foreground font-normal ml-1">
                / {progress?.total_stories_available || 0}
              </span>
            </span>
          </div>
        </div>
      </Card>

      <Card className="bg-card/80 border-border p-4 sm:p-5 rounded-xl hover:border-ring/50 transition-colors">
        <div className="flex items-center gap-3">
          <div className="size-10 rounded-xl bg-amber-500/10 border border-amber-500/20 text-amber-600 dark:text-amber-400 flex items-center justify-center shrink-0">
            <Layers className="size-5" />
          </div>
          <div className="min-w-0">
            <span className="text-xs text-muted-foreground font-medium block truncate">
              {t("progress.wordsSaved")}
            </span>
            <span className="text-2xl font-black text-foreground">
              {progress?.total_words_learned || 0}
            </span>
          </div>
        </div>
      </Card>

      <Card className="bg-card/80 border-border p-4 sm:p-5 rounded-xl hover:border-ring/50 transition-colors">
        <div className="flex items-center gap-3">
          <div className="size-10 rounded-xl bg-orange-500/10 border border-orange-500/20 text-orange-600 dark:text-orange-400 flex items-center justify-center shrink-0">
            <Flame className="size-5 fill-orange-500 dark:fill-orange-400" />
          </div>
          <div className="min-w-0">
            <span className="text-xs text-muted-foreground font-medium block truncate">
              {t("progress.dailyStreak")}
            </span>
            <span className="text-2xl font-black text-foreground">
              {progress?.current_streak_days || 0}{" "}
              <span className="text-xs font-normal text-muted-foreground ml-0.5">
                {t("progress.streakDaysSuffix")}
              </span>
            </span>
          </div>
        </div>
      </Card>

      <Card className="bg-card/80 border-border p-4 sm:p-5 rounded-xl hover:border-ring/50 transition-colors">
        <div className="flex items-center gap-3">
          <div className="size-10 rounded-xl bg-emerald-500/10 border border-emerald-500/20 text-emerald-600 dark:text-emerald-400 flex items-center justify-center shrink-0">
            <Trophy className="size-5" />
          </div>
          <div className="min-w-0">
            <span className="text-xs text-muted-foreground font-medium block truncate">
              {t("progress.averageQuiz")}
            </span>
            <span className="text-2xl font-black text-foreground">
              {progress?.average_quiz_score
                ? `${progress.average_quiz_score}%`
                : "—"}
            </span>
          </div>
        </div>
      </Card>
    </div>
  );
}

function OverviewTabContent({
  compList,
  compTotal,
  favList,
  favTotal,
  isLoadingCompleted,
  isLoadingFavorites,
  onClearFilter,
  onViewAllCompleted,
  onViewAllFavorites,
  selectedLevel,
  targetLanguageName,
}: {
  compList: StoryListItem[];
  compTotal: number;
  favList: StoryListItem[];
  favTotal: number;
  isLoadingCompleted: boolean;
  isLoadingFavorites: boolean;
  onClearFilter: () => void;
  onViewAllCompleted: () => void;
  onViewAllFavorites: () => void;
  selectedLevel: (typeof CEFR_TABS)[number];
  targetLanguageName: string;
}) {
  const { t } = useTranslation();

  // Curated preview (top 3) for Overview
  const favPreview = favList.slice(0, 3);
  const compPreview = compList.slice(0, 3);

  const isFiltered = selectedLevel !== "all";

  return (
    <div className="space-y-10">
      {/* Favorites Preview Section */}
      <div className="space-y-4">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-2">
            <Heart className="size-5 text-rose-500 fill-rose-500" />
            <h2 className="text-lg font-bold text-foreground tracking-tight">
              {t("progress.favoriteStories", { count: favTotal })}
            </h2>
          </div>
          {favTotal > 3 && (
            <button
              type="button"
              onClick={onViewAllFavorites}
              className="text-xs font-semibold text-sky-600 dark:text-sky-400 hover:underline transition-colors cursor-pointer flex items-center gap-1"
            >
              <span>{t("progress.viewAllFavorites")}</span>
            </button>
          )}
        </div>

        <StoryGridSection
          stories={favPreview}
          isLoading={isLoadingFavorites}
          emptyIcon={<Heart className="size-6 text-rose-500/80" />}
          emptyTitle={
            isFiltered
              ? t("progress.noFavoritesFiltered")
              : t("progress.emptyFavoritesOverview")
          }
          emptyDescription={
            isFiltered
              ? t("progress.emptyFavoritesTab")
              : t("progress.allFavoritesEmpty")
          }
          action={
            isFiltered
              ? { label: t("progress.allLevels"), onAction: onClearFilter }
              : {
                  label: t("home.heroTitle", { target: targetLanguageName }),
                  to: "/",
                }
          }
        />
      </div>

      {/* Completed Preview Section */}
      <div className="space-y-4">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-2">
            <CheckCircle2 className="size-5 text-emerald-600 dark:text-emerald-400" />
            <h2 className="text-lg font-bold text-foreground tracking-tight">
              {t("progress.completedStories", { count: compTotal })}
            </h2>
          </div>
          {compTotal > 3 && (
            <button
              type="button"
              onClick={onViewAllCompleted}
              className="text-xs font-semibold text-sky-600 dark:text-sky-400 hover:underline transition-colors cursor-pointer flex items-center gap-1"
            >
              <span>{t("progress.viewAllCompleted")}</span>
            </button>
          )}
        </div>

        <StoryGridSection
          stories={compPreview}
          isLoading={isLoadingCompleted}
          emptyIcon={
            <CheckCircle2 className="size-6 text-emerald-600/80 dark:text-emerald-400/80" />
          }
          emptyTitle={
            isFiltered
              ? t("progress.noCompletedFiltered")
              : t("progress.emptyCompletedOverview")
          }
          emptyDescription={
            isFiltered
              ? t("progress.emptyCompletedTab")
              : t("progress.allCompletedEmpty")
          }
          action={
            isFiltered
              ? { label: t("progress.allLevels"), onAction: onClearFilter }
              : {
                  label: t("home.heroTitle", { target: targetLanguageName }),
                  to: "/",
                }
          }
        />
      </div>
    </div>
  );
}

function FilteredStoryTabSection({
  allEmptyDesc,
  emptyDescription,
  emptyIcon,
  emptyTitle,
  filteredEmptyTitle,
  hasNextPage,
  heading,
  icon,
  isFetchingNextPage,
  isFiltered,
  isLoading,
  onClearFilter,
  onLoadMore,
  stories,
  targetLanguageName,
}: {
  allEmptyDesc: string;
  emptyDescription: string;
  emptyIcon: React.ReactNode;
  emptyTitle: string;
  filteredEmptyTitle: string;
  hasNextPage: boolean;
  heading: string;
  icon: React.ReactNode;
  isFetchingNextPage: boolean;
  isFiltered: boolean;
  isLoading: boolean;
  onClearFilter: () => void;
  onLoadMore: () => void;
  stories: StoryListItem[];
  targetLanguageName: string;
}) {
  const { t } = useTranslation();

  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between">
        <div className="flex items-center gap-2">
          {icon}
          <h2 className="text-lg font-bold text-foreground tracking-tight">
            {heading}
          </h2>
        </div>
        {isFiltered && (
          <button
            type="button"
            onClick={onClearFilter}
            className="text-xs text-muted-foreground hover:text-foreground transition-colors flex items-center gap-1 cursor-pointer"
          >
            <RotateCcw className="size-3" />
            <span>{t("progress.allLevels")}</span>
          </button>
        )}
      </div>

      <StoryGridSection
        stories={stories}
        isLoading={isLoading}
        emptyIcon={emptyIcon}
        emptyTitle={isFiltered ? filteredEmptyTitle : emptyTitle}
        emptyDescription={isFiltered ? emptyDescription : allEmptyDesc}
        action={
          isFiltered
            ? {
                label: t("progress.allLevels"),
                onAction: onClearFilter,
              }
            : {
                label: t("home.heroTitle", { target: targetLanguageName }),
                to: "/",
              }
        }
      />

      {hasNextPage && (
        <div className="flex justify-center pt-2">
          <Button
            type="button"
            variant="outline"
            onClick={onLoadMore}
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

function ProgressComponent() {
  const { t } = useTranslation();
  const { originLanguage, targetLanguage } = useLanguagePair();
  const navigate = Route.useNavigate();
  const searchParams = Route.useSearch();
  const activeTab = searchParams.tab ?? "overview";
  const selectedLevel = searchParams.level ?? "all";

  const {
    data: progress,
    isError: isProgressError,
    isLoading: isLoadingProgress,
    refetch: refetchProgress,
  } = useProgress({
    origin_language_code: originLanguage.code,
    target_language_code: targetLanguage.code,
  });

  const {
    data: favoritesInfinite,
    fetchNextPage: fetchNextFavorites,
    hasNextPage: hasNextFavorites,
    isFetchingNextPage: isFetchingNextFavorites,
    isLoading: isLoadingFavorites,
  } = useInfiniteStories({
    cefr_level: selectedLevel !== "all" ? selectedLevel : undefined,
    is_favorite: true,
    limit: 12,
    origin_language_code: originLanguage.code,
    target_language_code: targetLanguage.code,
  });

  const {
    data: completedInfinite,
    fetchNextPage: fetchNextCompleted,
    hasNextPage: hasNextCompleted,
    isFetchingNextPage: isFetchingNextCompleted,
    isLoading: isLoadingCompleted,
  } = useInfiniteStories({
    cefr_level: selectedLevel !== "all" ? selectedLevel : undefined,
    is_completed: true,
    limit: 12,
    origin_language_code: originLanguage.code,
    target_language_code: targetLanguage.code,
  });

  const favList = useMemo(
    () => favoritesInfinite?.pages.flatMap((page) => page.items) ?? [],
    [favoritesInfinite]
  );
  const compList = useMemo(
    () => completedInfinite?.pages.flatMap((page) => page.items) ?? [],
    [completedInfinite]
  );
  const favTotal = favoritesInfinite?.pages[0]?.total ?? favList.length;
  const compTotal = completedInfinite?.pages[0]?.total ?? compList.length;

  const handleTabChange = (tab: string) => {
    navigate({
      search: (prev) => ({
        ...prev,
        tab: tab as "overview" | "favorites" | "completed",
      }),
    });
  };

  const handleLevelChange = (lvl: (typeof CEFR_TABS)[number]) => {
    navigate({
      replace: true,
      search: (prev) => ({
        ...prev,
        level: lvl,
      }),
    });
  };

  const isFiltered = selectedLevel !== "all";

  return (
    <div className="min-h-screen bg-background text-foreground">
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-8 space-y-8">
        {/* Title & Tabs Bar */}
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 border-b border-border pb-5">
          <div>
            <h1 className="text-2xl sm:text-3xl font-extrabold text-foreground tracking-tight flex items-center gap-2.5">
              <div className="size-9 rounded-xl bg-sky-500/10 border border-sky-500/20 text-sky-600 dark:text-sky-400 flex items-center justify-center">
                <GraduationCap className="size-5" />
              </div>
              <span>{t("progress.title")}</span>
            </h1>
            <p className="text-xs sm:text-sm text-muted-foreground mt-1">
              {t("progress.subtitle", { target: targetLanguage.name })}
            </p>
          </div>

          <Tabs value={activeTab} onValueChange={handleTabChange}>
            <TabsList className="bg-card border border-border p-1">
              <TabsTrigger
                value="overview"
                className="text-xs font-semibold px-3 py-1.5"
              >
                {t("progress.overviewTab")}
              </TabsTrigger>
              <TabsTrigger
                value="favorites"
                className="text-xs font-semibold px-3 py-1.5 flex items-center gap-1.5"
              >
                <span>{t("common.favorites")}</span>
                <span className="text-xs px-1.5 py-0.5 rounded-full bg-rose-500/20 text-rose-600 dark:text-rose-300 font-bold">
                  {favTotal}
                </span>
              </TabsTrigger>
              <TabsTrigger
                value="completed"
                className="text-xs font-semibold px-3 py-1.5 flex items-center gap-1.5"
              >
                <span>{t("common.completed")}</span>
                <span className="text-xs px-1.5 py-0.5 rounded-full bg-emerald-500/20 text-emerald-600 dark:text-emerald-300 font-bold">
                  {compTotal}
                </span>
              </TabsTrigger>
            </TabsList>
          </Tabs>
        </div>

        {/* Global Learning Metrics Section */}
        <div className="space-y-3">
          <div className="flex items-center justify-between text-xs text-muted-foreground px-0.5">
            <div className="flex items-center gap-1.5 font-semibold text-foreground/80">
              <Sparkles className="size-3.5 text-sky-600 dark:text-sky-400" />
              <span>{t("progress.dashboardTitle")}</span>
            </div>
            <span className="text-muted-foreground">{targetLanguage.name}</span>
          </div>

          <MetricsGrid
            progress={progress}
            isLoading={isLoadingProgress}
            isError={isProgressError}
            onRetry={() => refetchProgress()}
          />
        </div>

        {/* CEFR Level Filter Bar with Descriptors */}
        <div className="space-y-2 pt-2 border-t border-border">
          <div className="flex items-center gap-1.5 overflow-x-auto pb-1.5 max-w-full scrollbar-none">
            {CEFR_TABS.map((lvl) => {
              const isSelected = selectedLevel === lvl;
              const descriptorKey = CEFR_DESCRIPTOR_KEYS[lvl];
              const descriptor = descriptorKey ? t(descriptorKey) : undefined;

              return (
                <button
                  key={lvl}
                  type="button"
                  onClick={() => handleLevelChange(lvl)}
                  className={`px-3 py-1.5 text-xs rounded-xl transition-all border shrink-0 flex items-center gap-1.5 cursor-pointer ${
                    isSelected
                      ? "bg-sky-500 border-sky-500 text-white font-bold shadow-md shadow-sky-500/20"
                      : "bg-card border-border text-muted-foreground hover:text-foreground font-medium"
                  }`}
                >
                  <span>
                    {lvl === "all"
                      ? t("progress.allLevels")
                      : t("progress.levelPrefix", { level: lvl })}
                  </span>
                  {descriptor && (
                    <span
                      className={`text-xs opacity-75 font-normal ${
                        isSelected ? "text-sky-100" : "text-muted-foreground"
                      }`}
                    >
                      ({descriptor})
                    </span>
                  )}
                </button>
              );
            })}
          </div>
        </div>

        {/* Overview Tab: Displays Curated Previews */}
        {activeTab === "overview" && (
          <OverviewTabContent
            compList={compList}
            compTotal={compTotal}
            favList={favList}
            favTotal={favTotal}
            isLoadingCompleted={isLoadingCompleted}
            isLoadingFavorites={isLoadingFavorites}
            onClearFilter={() => handleLevelChange("all")}
            onViewAllCompleted={() => handleTabChange("completed")}
            onViewAllFavorites={() => handleTabChange("favorites")}
            selectedLevel={selectedLevel}
            targetLanguageName={targetLanguage.name}
          />
        )}

        {/* Dedicated Favorites Tab */}
        {activeTab === "favorites" && (
          <FilteredStoryTabSection
            icon={<Heart className="size-5 text-rose-500 fill-rose-500" />}
            heading={t("progress.favoriteStories", { count: favTotal })}
            stories={favList}
            isLoading={isLoadingFavorites}
            isFiltered={isFiltered}
            emptyIcon={<Heart className="size-6 text-rose-500/80" />}
            filteredEmptyTitle={t("progress.noFavoritesFiltered")}
            emptyTitle={t("progress.emptyFavoritesTab")}
            emptyDescription={t("progress.emptyFavoritesTab")}
            allEmptyDesc={t("progress.allFavoritesEmpty")}
            hasNextPage={Boolean(hasNextFavorites)}
            isFetchingNextPage={isFetchingNextFavorites}
            onClearFilter={() => handleLevelChange("all")}
            onLoadMore={() => fetchNextFavorites()}
            targetLanguageName={targetLanguage.name}
          />
        )}

        {/* Dedicated Completed Tab */}
        {activeTab === "completed" && (
          <FilteredStoryTabSection
            icon={
              <CheckCircle2 className="size-5 text-emerald-600 dark:text-emerald-400" />
            }
            heading={t("progress.completedStories", { count: compTotal })}
            stories={compList}
            isLoading={isLoadingCompleted}
            isFiltered={isFiltered}
            emptyIcon={
              <CheckCircle2 className="size-6 text-emerald-600/80 dark:text-emerald-400/80" />
            }
            filteredEmptyTitle={t("progress.noCompletedFiltered")}
            emptyTitle={t("progress.emptyCompletedTab")}
            emptyDescription={t("progress.emptyCompletedTab")}
            allEmptyDesc={t("progress.allCompletedEmpty")}
            hasNextPage={Boolean(hasNextCompleted)}
            isFetchingNextPage={isFetchingNextCompleted}
            onClearFilter={() => handleLevelChange("all")}
            onLoadMore={() => fetchNextCompleted()}
            targetLanguageName={targetLanguage.name}
          />
        )}
      </div>
    </div>
  );
}
