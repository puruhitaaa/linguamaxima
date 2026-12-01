import { Card, CardContent } from "@linguamaxima/ui/components/card";
import { Link } from "@tanstack/react-router";
import { BookOpen, CheckCircle2, Clock, Headphones, Heart } from "lucide-react";
import { useEffect, useState } from "react";

import { useTranslation } from "../lib/i18n";
import { getLanguageFlag } from "../lib/language-context";
import { useToggleFavorite } from "../lib/queries";
import type { StoryListItem, CEFRLevel } from "../types/api";

const LEVEL_COLORS: Record<CEFRLevel, string> = {
  A1: "bg-emerald-500/20 text-emerald-300 border-emerald-400/40",
  A2: "bg-teal-500/20 text-teal-300 border-teal-400/40",
  B1: "bg-amber-500/20 text-amber-300 border-amber-400/40",
  B2: "bg-orange-500/20 text-orange-300 border-orange-400/40",
  C1: "bg-purple-500/20 text-purple-300 border-purple-400/40",
  C2: "bg-rose-500/20 text-rose-300 border-rose-400/40",
};

export function StoryCard({
  story,
  priority = false,
}: {
  priority?: boolean;
  story: StoryListItem;
}) {
  const { t, tCategory } = useTranslation();
  const toggleFavorite = useToggleFavorite();
  const [imgError, setImgError] = useState(false);

  useEffect(() => {
    setImgError(false);
  }, [story.image_url]);

  const handleFavorite = (e: React.MouseEvent) => {
    e.preventDefault();
    e.stopPropagation();
    toggleFavorite.mutate(story.id);
  };

  const levelColorClass = LEVEL_COLORS[story.cefr_level] || LEVEL_COLORS.A1;

  const isToggling =
    toggleFavorite.isPending && toggleFavorite.variables === story.id;

  return (
    <Card className="group relative overflow-hidden pt-0 border-border bg-card/80 hover:bg-card transition-all duration-300 hover:border-primary/40 hover:shadow-lg hover:shadow-sky-500/5 flex flex-col h-full rounded-xl">
      <div className="relative aspect-video w-full overflow-hidden bg-muted pointer-events-none">
        {story.image_url && !imgError ? (
          <img
            src={story.image_url}
            alt={story.title}
            width={800}
            height={450}
            onError={() => setImgError(true)}
            className="h-full w-full object-cover transition-transform duration-500 group-hover:scale-105"
            loading={priority ? "eager" : "lazy"}
            fetchPriority={priority ? "high" : undefined}
            decoding="async"
          />
        ) : (
          <div className="h-full w-full bg-gradient-to-br from-muted to-background flex items-center justify-center">
            <BookOpen className="size-10 text-muted-foreground/50" />
          </div>
        )}

        {/* Top-left badges: CEFR & Audio indicator */}
        <div className="absolute top-2.5 left-2.5 flex items-center gap-1.5 flex-wrap z-10">
          <span
            className={`px-2 py-0.5 text-xs font-bold rounded-md border ${levelColorClass} backdrop-blur-md bg-black/75`}
          >
            {story.cefr_level}
          </span>
          {story.audio_url && (
            <span className="px-2 py-0.5 text-xs font-medium rounded-md border border-white/15 bg-black/75 text-sky-300 backdrop-blur-md flex items-center gap-1">
              <Headphones className="size-3" />
              <span>{t("common.audio")}</span>
            </span>
          )}
        </div>

        {/* Completed badge */}
        {story.is_completed && (
          <div className="absolute bottom-2.5 right-2.5 z-10 flex items-center gap-1 px-2 py-0.5 rounded-md bg-emerald-950/90 border border-emerald-500/40 text-emerald-300 text-xs font-medium backdrop-blur-md">
            <CheckCircle2 className="size-3.5" />
            <span>{t("common.read")}</span>
            {story.quiz_score !== null && story.quiz_score !== undefined && (
              <span className="font-semibold text-white ml-0.5">
                {story.quiz_score}%
              </span>
            )}
          </div>
        )}
      </div>

      {/* Favorite button - interactive decoupled overlay */}
      <button
        type="button"
        onClick={handleFavorite}
        disabled={isToggling}
        className={`absolute top-2.5 right-2.5 z-20 p-1.5 rounded-full backdrop-blur-md transition-all focus:outline-none focus:ring-2 focus:ring-rose-500 ${
          story.is_favorite
            ? "bg-rose-500/20 text-rose-400 hover:bg-rose-500/30"
            : "bg-black/60 text-neutral-200 hover:text-rose-400 hover:bg-black/80"
        } ${isToggling ? "opacity-70 scale-95" : ""}`}
        aria-label={
          story.is_favorite ? t("story.favorited") : t("story.favorite")
        }
      >
        <Heart
          className={`size-4 transition-transform active:scale-125 ${
            story.is_favorite ? "fill-rose-500" : ""
          }`}
        />
      </button>

      {/* Card body - selectable text, interactive links */}
      <CardContent className="p-4 flex flex-col flex-1 justify-between gap-3 relative z-10 pointer-events-auto">
        <div>
          {/* Metadata chips */}
          <div className="flex items-center gap-1.5 mb-2 flex-wrap">
            {story.language_pair && (
              <span className="px-2 py-0.5 text-xs font-semibold rounded-md border border-sky-500/20 bg-sky-500/10 text-sky-600 dark:text-sky-400">
                {getLanguageFlag(story.language_pair.target_language.code)}{" "}
                {story.language_pair.target_language.code.toUpperCase()}
              </span>
            )}
            {story.category && (
              <span className="px-2 py-0.5 text-xs font-medium rounded-md border border-border bg-muted text-muted-foreground">
                {tCategory(story.category.slug)}
              </span>
            )}
          </div>

          <h3 className="font-semibold text-foreground text-base group-hover:text-primary transition-colors line-clamp-2 leading-snug">
            <Link
              to="/stories/$storyId"
              params={{ storyId: story.id.toString() }}
              className="hover:underline focus:outline-none after:content-[''] after:absolute after:inset-0 after:z-0"
            >
              {story.title}
            </Link>
          </h3>
          {story.title_translated && (
            <p className="text-xs text-muted-foreground font-normal line-clamp-1 mt-1 italic select-text">
              {story.title_translated}
            </p>
          )}
          {story.summary && (
            <p className="text-xs text-muted-foreground line-clamp-2 mt-2 leading-relaxed select-text">
              {story.summary}
            </p>
          )}
        </div>

        <div className="flex items-center justify-between text-xs text-muted-foreground pt-2 border-t border-border">
          <div className="flex items-center gap-1">
            <Clock className="size-3.5 text-muted-foreground" />
            <span>
              {story.estimated_reading_minutes} {t("common.minRead")}
            </span>
          </div>
          <div className="flex items-center gap-1">
            <BookOpen className="size-3.5 text-muted-foreground" />
            <span>
              {story.word_count} {t("common.words")}
            </span>
          </div>
        </div>
      </CardContent>
    </Card>
  );
}
