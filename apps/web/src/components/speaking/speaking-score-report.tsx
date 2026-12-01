import { Badge } from "@linguamaxima/ui/components/badge";
import { Button } from "@linguamaxima/ui/components/button";
import { Progress } from "@linguamaxima/ui/components/progress";
import {
  ArrowRight,
  Award,
  CheckCircle2,
  Clock,
  Layers,
  Loader2,
  RotateCcw,
  Sparkles,
  TrendingDown,
  TrendingUp,
} from "lucide-react";

import { useTranslation } from "../../lib/i18n";
import { useBoostSpeakingFlashcards } from "../../lib/queries";
import type { SpeakingAttemptResult } from "../../types/api";

interface SpeakingScoreReportProps {
  attempt: SpeakingAttemptResult;
  onRetryPrompt: () => void;
}

function DeltaPill({
  delta,
  suffix = "",
}: {
  delta?: number | null;
  suffix?: string;
}) {
  if (delta === undefined || delta === null) {
    return null;
  }
  if (delta === 0) {
    return (
      <Badge variant="outline" className="text-[11px]">
        0{suffix} vs avg
      </Badge>
    );
  }
  const positive = delta > 0;
  return (
    <Badge
      variant="outline"
      className={`text-[11px] gap-1 ${
        positive
          ? "border-emerald-500/40 bg-emerald-500/10 text-emerald-700 dark:text-emerald-300"
          : "border-amber-500/40 bg-amber-500/10 text-amber-700 dark:text-amber-300"
      }`}
    >
      {positive ? (
        <TrendingUp className="size-3" />
      ) : (
        <TrendingDown className="size-3" />
      )}
      <span>
        {positive ? `+${delta}` : delta}
        {suffix} vs avg
      </span>
    </Badge>
  );
}

function getScoreRingClass(score: number): string {
  if (score >= 80) {
    return "border-emerald-500/40 bg-emerald-500/10 text-emerald-600 dark:text-emerald-300";
  }
  if (score >= 60) {
    return "border-sky-500/40 bg-sky-500/10 text-sky-600 dark:text-sky-300";
  }
  return "border-amber-500/40 bg-amber-500/10 text-amber-600 dark:text-amber-300";
}

export function SpeakingScoreReport({
  attempt,
  onRetryPrompt,
}: SpeakingScoreReportProps) {
  const { t } = useTranslation();
  const boostFlashcards = useBoostSpeakingFlashcards();

  const totalVocab = attempt.vocab_used.length + attempt.vocab_missed.length;
  const pillars = [
    {
      delta: attempt.progress_delta.pillar_deltas.task_coherence,
      key: "task_coherence",
      label: "Task & Coherence",
      score: attempt.rubric_scores.task_coherence,
    },
    {
      delta: attempt.progress_delta.pillar_deltas.grammar_inflection,
      key: "grammar_inflection",
      label: "Grammar & Inflection",
      score: attempt.rubric_scores.grammar_inflection,
    },
    {
      delta: attempt.progress_delta.pillar_deltas.vocabulary_range,
      key: "vocabulary_range",
      label: "Vocabulary Range",
      score: attempt.rubric_scores.vocabulary_range,
    },
    {
      delta: attempt.progress_delta.pillar_deltas.naturalness_clarity,
      key: "naturalness_clarity",
      label: "Naturalness & Clarity",
      score: attempt.rubric_scores.naturalness_clarity,
    },
  ];

  return (
    <div className="rounded-2xl border border-border bg-card p-6 space-y-6 shadow-lg">
      {/* Headline 0-100 Score + Performed CEFR Band + Delta */}
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-4 border-b border-border pb-5">
        <div className="flex items-center gap-4">
          <div
            className={`size-20 rounded-2xl border-2 flex flex-col items-center justify-center shrink-0 ${getScoreRingClass(
              attempt.overall_score
            )}`}
          >
            <span className="text-2xl font-black leading-none">
              {attempt.overall_score}
            </span>
            <span className="text-[10px] font-bold uppercase tracking-wider opacity-80">
              / 100
            </span>
          </div>

          <div className="space-y-1.5">
            <div className="flex flex-wrap items-center gap-2">
              <span className="text-xs font-bold uppercase tracking-wider text-muted-foreground">
                {t("speaking.overallScoreLabel")}
              </span>
              <Badge className="bg-sky-500/15 text-sky-700 dark:text-sky-300 border-sky-500/30 gap-1 text-xs font-bold">
                <Award className="size-3.5" />
                <span>
                  {t("speaking.performedCefrLabel")}: {attempt.performed_cefr}
                </span>
              </Badge>
              <Badge variant="outline" className="text-xs">
                Target: {attempt.cefr_level}
              </Badge>
              {attempt.progress_delta.baseline_attempt_count > 0 && (
                <DeltaPill
                  delta={attempt.progress_delta.score_delta}
                  suffix=" pts"
                />
              )}
            </div>
            <p className="text-sm text-foreground leading-relaxed">
              {attempt.summary}
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          {attempt.boostable_flashcard_ids.length > 0 && (
            <Button
              type="button"
              variant="outline"
              size="sm"
              disabled={
                attempt.flashcards_boosted ||
                boostFlashcards.isPending ||
                boostFlashcards.isSuccess
              }
              onClick={() => boostFlashcards.mutate(attempt.id)}
              className="gap-1.5 rounded-xl border-emerald-500/40 bg-emerald-500/10 text-emerald-700 dark:text-emerald-300 hover:bg-emerald-500/20 text-xs font-semibold cursor-pointer"
            >
              {boostFlashcards.isPending ? (
                <Loader2 className="size-3.5 animate-spin" />
              ) : (
                <Layers className="size-3.5" />
              )}
              <span>
                {attempt.flashcards_boosted || boostFlashcards.isSuccess
                  ? t("speaking.boostedBadge")
                  : t("speaking.boostFlashcardsBtn", {
                      count: attempt.boostable_flashcard_ids.length,
                    })}
              </span>
            </Button>
          )}

          <Button
            type="button"
            variant="outline"
            size="sm"
            onClick={onRetryPrompt}
            className="gap-1.5 rounded-xl text-xs font-semibold cursor-pointer"
          >
            <RotateCcw className="size-3.5" />
            <span>{t("speaking.retrySamePrompt")}</span>
          </Button>
        </div>
      </div>

      {/* Deterministic Telemetry Strip */}
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
        <div className="rounded-xl border border-border bg-background/70 p-3 space-y-0.5">
          <span className="text-[11px] font-semibold text-muted-foreground block">
            {t("speaking.vocabActivatedLabel")}
          </span>
          <span className="text-lg font-extrabold text-foreground">
            {attempt.vocab_used.length}
            <span className="text-xs font-medium text-muted-foreground">
              /{totalVocab}
            </span>
          </span>
        </div>

        <div className="rounded-xl border border-border bg-background/70 p-3 space-y-0.5">
          <span className="text-[11px] font-semibold text-muted-foreground block">
            Speaking Pace
          </span>
          <div className="flex items-center gap-2">
            <span className="text-lg font-extrabold text-foreground">
              {attempt.words_per_minute} WPM
            </span>
          </div>
        </div>

        <div className="rounded-xl border border-border bg-background/70 p-3 space-y-0.5">
          <span className="text-[11px] font-semibold text-muted-foreground flex items-center gap-1">
            <Clock className="size-3" />
            <span>Duration</span>
          </span>
          <span className="text-lg font-extrabold text-foreground">
            {Math.round(attempt.duration_seconds)}s
          </span>
        </div>

        <div className="rounded-xl border border-border bg-background/70 p-3 space-y-0.5">
          <span className="text-[11px] font-semibold text-muted-foreground block">
            Words Spoken
          </span>
          <span className="text-lg font-extrabold text-foreground">
            {attempt.word_count}
          </span>
        </div>
      </div>

      {/* 4-Pillar Rubric Breakdown (0-25 each) */}
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
        {pillars.map((p) => (
          <div
            key={p.key}
            className="rounded-xl border border-border bg-background/70 p-3.5 space-y-2"
          >
            <div className="flex items-center justify-between text-xs">
              <span className="font-bold text-foreground">{p.label}</span>
              <div className="flex items-center gap-2">
                {p.delta !== undefined && p.delta !== 0 && (
                  <span
                    className={`text-[10px] font-semibold ${
                      p.delta > 0
                        ? "text-emerald-600 dark:text-emerald-400"
                        : "text-amber-600 dark:text-amber-400"
                    }`}
                  >
                    {p.delta > 0 ? `+${p.delta}` : p.delta}
                  </span>
                )}
                <span className="font-mono font-bold text-foreground">
                  {p.score}/25
                </span>
              </div>
            </div>
            <Progress value={(p.score / 25) * 100} className="h-2" />
          </div>
        ))}
      </div>

      {/* Pronunciation Note (Phase 3) */}
      {attempt.pronunciation_note && (
        <div className="rounded-xl border border-indigo-500/25 bg-indigo-500/10 p-4 text-xs text-indigo-700 dark:text-indigo-200 flex items-start gap-2.5">
          <Sparkles className="size-4 shrink-0 mt-0.5 text-indigo-500" />
          <div>
            <span className="font-bold block mb-1">Pronunciation Coaching</span>
            <p className="leading-relaxed">{attempt.pronunciation_note}</p>
          </div>
        </div>
      )}

      {/* Strengths & Next Focus Tip */}
      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
        {attempt.strengths.length > 0 && (
          <div className="rounded-xl border border-emerald-500/25 bg-emerald-500/5 p-4 space-y-2">
            <h4 className="text-xs font-bold uppercase tracking-wider text-emerald-700 dark:text-emerald-300 flex items-center gap-1.5">
              <CheckCircle2 className="size-3.5" />
              <span>What Went Well</span>
            </h4>
            <ul className="space-y-1.5 text-xs text-foreground/90">
              {attempt.strengths.map((s) => (
                <li key={s} className="flex items-start gap-1.5">
                  <span className="text-emerald-500 mt-0.5">•</span>
                  <span>{s}</span>
                </li>
              ))}
            </ul>
          </div>
        )}

        <div className="rounded-xl border border-sky-500/25 bg-sky-500/5 p-4 space-y-2">
          <h4 className="text-xs font-bold uppercase tracking-wider text-sky-700 dark:text-sky-300 flex items-center gap-1.5">
            <Sparkles className="size-3.5" />
            <span>Next Retry Focus</span>
          </h4>
          <p className="text-xs text-foreground/90 leading-relaxed">
            {attempt.next_focus_tip}
          </p>
          {attempt.error_tags.length > 0 && (
            <div className="flex flex-wrap gap-1.5 pt-1">
              {attempt.error_tags.map((tag) => (
                <Badge
                  key={tag}
                  variant="outline"
                  className="text-[10px] border-border bg-background/80"
                >
                  #{tag}
                </Badge>
              ))}
            </div>
          )}
        </div>
      </div>

      {/* 3-Column Sentence Upgrade Diffs */}
      {attempt.upgrade_diffs.length > 0 && (
        <div className="space-y-3">
          <h4 className="text-xs font-bold uppercase tracking-wider text-muted-foreground">
            {t("speaking.upgradeDiffTitle")}
          </h4>
          <div className="space-y-3">
            {attempt.upgrade_diffs.map((diff, idx) => (
              <div
                key={`${diff.spoken}-${idx}`}
                className="rounded-xl border border-border bg-background/80 p-4 space-y-2.5"
              >
                <div className="grid grid-cols-1 md:grid-cols-3 gap-3 text-xs">
                  <div className="rounded-lg bg-rose-500/10 border border-rose-500/20 p-2.5 space-y-1">
                    <span className="text-[10px] font-bold uppercase text-rose-600 dark:text-rose-300 block">
                      What you said
                    </span>
                    <p className="text-foreground font-medium">{diff.spoken}</p>
                  </div>

                  <div className="rounded-lg bg-amber-500/10 border border-amber-500/20 p-2.5 space-y-1">
                    <span className="text-[10px] font-bold uppercase text-amber-600 dark:text-amber-300 flex items-center gap-1">
                      <ArrowRight className="size-3" />
                      <span>Corrected</span>
                    </span>
                    <p className="text-foreground font-medium">
                      {diff.corrected}
                    </p>
                  </div>

                  <div className="rounded-lg bg-emerald-500/10 border border-emerald-500/20 p-2.5 space-y-1">
                    <span className="text-[10px] font-bold uppercase text-emerald-600 dark:text-emerald-300 flex items-center gap-1">
                      <Sparkles className="size-3" />
                      <span>More natural</span>
                    </span>
                    <p className="text-foreground font-medium">
                      {diff.natural}
                    </p>
                  </div>
                </div>

                <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-muted-foreground">
                  <span>{diff.explanation}</span>
                  {diff.error_tag && (
                    <Badge variant="outline" className="text-[10px]">
                      #{diff.error_tag}
                    </Badge>
                  )}
                </div>
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}
