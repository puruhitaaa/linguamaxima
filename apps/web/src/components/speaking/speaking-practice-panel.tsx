import { Badge } from "@linguamaxima/ui/components/badge";
import { Button } from "@linguamaxima/ui/components/button";
import { Skeleton } from "@linguamaxima/ui/components/skeleton";
import {
  AlertCircle,
  Languages,
  ListChecks,
  RefreshCw,
  RotateCcw,
} from "lucide-react";
import { useEffect, useMemo, useRef, useState } from "react";

import { useTranslation } from "../../lib/i18n";
import {
  useEvaluateSpeakingAttempt,
  usePrepareSpeakingPrompt,
} from "../../lib/queries";
import type {
  CEFRLevel,
  SpeakingAttemptResult,
  SpeakingPrompt,
  SpeakingPromptPreparePayload,
} from "../../types/api";
import { SpeakingRecorder } from "./speaking-recorder";
import { SpeakingScoreReport } from "./speaking-score-report";
import { SpeakingWordBankPanel } from "./speaking-word-bank";

interface SpeakingPracticePanelProps {
  initialPrompt?: SpeakingPrompt | null;
  onAttemptScored?: (attempt: SpeakingAttemptResult) => void;
  prepareRequest?: SpeakingPromptPreparePayload | null;
}

const LEVEL_COLORS: Record<CEFRLevel, string> = {
  A1: "bg-emerald-500/15 text-emerald-600 dark:text-emerald-300 border-emerald-500/30",
  A2: "bg-teal-500/15 text-teal-600 dark:text-teal-300 border-teal-500/30",
  B1: "bg-amber-500/15 text-amber-600 dark:text-amber-300 border-amber-500/30",
  B2: "bg-orange-500/15 text-orange-600 dark:text-orange-300 border-orange-500/30",
  C1: "bg-purple-500/15 text-purple-600 dark:text-purple-300 border-purple-500/30",
  C2: "bg-rose-500/15 text-rose-600 dark:text-rose-300 border-rose-500/30",
};

function getPromptLanguageMeta(prompt: SpeakingPrompt) {
  const originCode = prompt.language_pair?.origin_language.code ?? "id";
  const targetCode = prompt.language_pair?.target_language.code ?? "de";
  return {
    originCode,
    originName:
      prompt.language_pair?.origin_language.name ?? originCode.toUpperCase(),
    targetCode,
    targetName:
      prompt.language_pair?.target_language.name ?? targetCode.toUpperCase(),
  };
}

interface ScenarioPromptCardProps {
  canRegenerate: boolean;
  guidingQuestionsLabel: string;
  isRegenerating: boolean;
  onRegenerate: () => void;
  onToggleTranslation: () => void;
  originName: string;
  prompt: SpeakingPrompt;
  showTranslation: boolean;
  targetName: string;
}

function ScenarioPromptCard({
  canRegenerate,
  guidingQuestionsLabel,
  isRegenerating,
  onRegenerate,
  onToggleTranslation,
  originName,
  prompt,
  showTranslation,
  targetName,
}: ScenarioPromptCardProps) {
  return (
    <section className="rounded-2xl border border-border bg-gradient-to-br from-sky-500/10 via-card to-card p-5 sm:p-6 space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-2">
          <Badge
            variant="outline"
            className={`text-xs font-bold ${LEVEL_COLORS[prompt.cefr_level]}`}
          >
            CEFR {prompt.cefr_level}
          </Badge>
          <Badge variant="outline" className="text-xs">
            {originName} → {targetName}
          </Badge>
          {prompt.best_score !== null && prompt.best_score !== undefined && (
            <Badge className="bg-emerald-500/15 text-emerald-700 dark:text-emerald-300 border-emerald-500/30 text-xs">
              Best: {prompt.best_score}/100
            </Badge>
          )}
        </div>

        <div className="flex items-center gap-2">
          {prompt.scenario_prompt_translated && (
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={onToggleTranslation}
              className="gap-1.5 text-xs rounded-xl h-8 cursor-pointer"
            >
              <Languages className="size-3.5" />
              <span>
                {showTranslation ? "Hide Translation" : "Show Translation"}
              </span>
            </Button>
          )}
          {canRegenerate && (
            <Button
              type="button"
              variant="outline"
              size="sm"
              disabled={isRegenerating}
              onClick={onRegenerate}
              className="gap-1.5 text-xs rounded-xl h-8 cursor-pointer"
            >
              <RefreshCw
                className={`size-3.5 ${isRegenerating ? "animate-spin" : ""}`}
              />
              <span>New Prompt</span>
            </Button>
          )}
        </div>
      </div>

      <div className="space-y-2">
        <h2 className="text-xl sm:text-2xl font-extrabold text-foreground tracking-tight">
          {prompt.title}
        </h2>
        {showTranslation && prompt.title_translated && (
          <p className="text-xs font-medium text-muted-foreground">
            {prompt.title_translated}
          </p>
        )}
        <p className="text-sm sm:text-base text-foreground/95 leading-relaxed">
          {prompt.scenario_prompt}
        </p>
        {showTranslation && prompt.scenario_prompt_translated && (
          <p className="text-xs sm:text-sm text-muted-foreground leading-relaxed pt-1 border-t border-border/60">
            {prompt.scenario_prompt_translated}
          </p>
        )}
      </div>

      {prompt.guiding_questions.length > 0 && (
        <div className="rounded-xl border border-border bg-background/70 p-3.5 space-y-2">
          <span className="text-[11px] font-bold uppercase tracking-wider text-muted-foreground flex items-center gap-1.5">
            <ListChecks className="size-3.5 text-sky-600 dark:text-sky-400" />
            <span>{guidingQuestionsLabel}</span>
          </span>
          <ul className="space-y-1 text-xs text-foreground/90">
            {prompt.guiding_questions.map((q) => (
              <li key={q} className="flex items-start gap-2">
                <span className="text-sky-500 font-bold">•</span>
                <span>{q}</span>
              </li>
            ))}
          </ul>
        </div>
      )}
    </section>
  );
}

export function SpeakingPracticePanel({
  initialPrompt = null,
  onAttemptScored,
  prepareRequest = null,
}: SpeakingPracticePanelProps) {
  const { t } = useTranslation();
  const prepareMutation = usePrepareSpeakingPrompt();
  const evaluateMutation = useEvaluateSpeakingAttempt();

  const [prompt, setPrompt] = useState<SpeakingPrompt | null>(initialPrompt);
  const [showTranslation, setShowTranslation] = useState(false);
  const [attempt, setAttempt] = useState<SpeakingAttemptResult | null>(null);
  const [resetSignal, setResetSignal] = useState(0);
  const lastInitialPromptIdRef = useRef<number | null>(
    initialPrompt?.id ?? null
  );
  const lastPreparedKeyRef = useRef<string>("");

  const { mutate: preparePrompt } = prepareMutation;

  const requestKey = useMemo(
    () => (prepareRequest ? JSON.stringify(prepareRequest) : ""),
    [prepareRequest]
  );

  useEffect(() => {
    if (initialPrompt) {
      setPrompt(initialPrompt);
      if (lastInitialPromptIdRef.current !== initialPrompt.id) {
        lastInitialPromptIdRef.current = initialPrompt.id;
        setAttempt(null);
      }
      return;
    }
    if (!prepareRequest || !requestKey) {
      return;
    }
    if (lastPreparedKeyRef.current === requestKey) {
      return;
    }
    lastPreparedKeyRef.current = requestKey;
    setAttempt(null);
    preparePrompt(prepareRequest, {
      onSuccess: (nextPrompt) => {
        setPrompt(nextPrompt);
      },
    });
  }, [initialPrompt, preparePrompt, prepareRequest, requestKey]);

  const handleRegeneratePrompt = () => {
    if (!prepareRequest) {
      return;
    }
    setAttempt(null);
    setResetSignal((prev) => prev + 1);
    preparePrompt(
      { ...prepareRequest, force_regenerate: true },
      {
        onSuccess: (nextPrompt) => {
          setPrompt(nextPrompt);
        },
      }
    );
  };

  const handleRetrySamePrompt = () => {
    setAttempt(null);
    setResetSignal((prev) => prev + 1);
  };

  const handleEvaluate = (payload: {
    durationSeconds: number;
    pauseCount: number;
    pronunciationNote?: string | null;
    sttProvider?: string | null;
    transcript: string;
    wordsPerMinute: number;
  }) => {
    if (!prompt) {
      return;
    }
    evaluateMutation.mutate(
      {
        duration_seconds: payload.durationSeconds,
        pause_count: payload.pauseCount,
        prompt_id: prompt.id,
        pronunciation_note: payload.pronunciationNote ?? null,
        stt_provider: payload.sttProvider ?? null,
        transcript: payload.transcript,
        words_per_minute: payload.wordsPerMinute,
      },
      {
        onSuccess: (res) => {
          setAttempt(res);
          onAttemptScored?.(res);
        },
      }
    );
  };

  if (prepareMutation.isPending && !prompt) {
    return (
      <div className="space-y-4">
        <Skeleton className="h-44 rounded-2xl" />
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
          <Skeleton className="h-80 lg:col-span-5 rounded-2xl" />
          <Skeleton className="h-80 lg:col-span-7 rounded-2xl" />
        </div>
      </div>
    );
  }

  if (prepareMutation.isError && !prompt) {
    return (
      <div className="rounded-2xl border border-rose-500/30 bg-rose-500/10 p-6 text-center space-y-3">
        <AlertCircle className="size-6 text-rose-500 mx-auto" />
        <p className="text-sm font-semibold text-foreground">
          {prepareMutation.error?.message ||
            "Could not prepare speaking prompt"}
        </p>
        {prepareRequest && (
          <Button
            type="button"
            variant="outline"
            size="sm"
            onClick={() => prepareMutation.mutate(prepareRequest)}
            className="gap-1.5 cursor-pointer"
          >
            <RotateCcw className="size-3.5" />
            <span>{t("common.retry")}</span>
          </Button>
        )}
      </div>
    );
  }

  if (!prompt) {
    return null;
  }

  const { originCode, originName, targetCode, targetName } =
    getPromptLanguageMeta(prompt);

  return (
    <div className="space-y-6">
      <ScenarioPromptCard
        canRegenerate={Boolean(prepareRequest)}
        guidingQuestionsLabel={t("speaking.guidingQuestionsLabel")}
        isRegenerating={prepareMutation.isPending}
        onRegenerate={handleRegeneratePrompt}
        onToggleTranslation={() => setShowTranslation((prev) => !prev)}
        originName={originName}
        prompt={prompt}
        showTranslation={showTranslation}
        targetName={targetName}
      />

      {/* Word Bank + Mic Recorder 2-Column Workspace */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        <div className="lg:col-span-5">
          <SpeakingWordBankPanel
            wordBank={prompt.word_bank}
            targetLanguageCode={targetCode}
            vocabUsed={attempt?.vocab_used}
          />
        </div>

        <div className="lg:col-span-7">
          <SpeakingRecorder
            key={`${prompt.id}-${resetSignal}`}
            promptId={prompt.id}
            targetDurationSeconds={prompt.target_duration_seconds}
            targetLanguageCode={targetCode}
            originLanguageCode={originCode}
            targetLanguageName={targetName}
            originLanguageName={originName}
            isEvaluating={evaluateMutation.isPending}
            onResetAttempt={() => setAttempt(null)}
            onSubmitForEvaluation={handleEvaluate}
          />
        </div>
      </div>

      {/* Evaluation Report */}
      {attempt && (
        <SpeakingScoreReport
          attempt={attempt}
          onRetryPrompt={handleRetrySamePrompt}
        />
      )}
    </div>
  );
}
