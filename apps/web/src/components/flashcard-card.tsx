import { Button } from "@linguamaxima/ui/components/button";
import { Eye, EyeOff, RotateCw, Volume2 } from "lucide-react";
import { useCallback, useEffect, useRef, useState } from "react";

import { playPronunciationAudio } from "../lib/audio";
import {
  getFlashcardDisplayData,
  getGenderBadge,
} from "../lib/flashcard-utils";
import { useTranslation } from "../lib/i18n";
import { useLanguagePair } from "../lib/language-context";
import type { Flashcard } from "../types/api";

const FLASHCARD_RATE_KEYS: Record<string, number> = {
  "1": 0,
  "2": 3,
  "3": 4,
  "4": 5,
};

function isShortcutBlockedTarget(target: EventTarget | null): boolean {
  if (!(target instanceof HTMLElement)) {
    return false;
  }
  const blockedTags = new Set(["INPUT", "TEXTAREA", "SELECT", "BUTTON", "A"]);
  return (
    blockedTags.has(target.tagName) ||
    target.isContentEditable ||
    Boolean(
      target.closest(
        "[role='dialog'], [role='alertdialog'], [aria-modal='true']"
      )
    )
  );
}

interface FlashcardCardProps {
  card: Flashcard;
  onRate: (quality: number) => void;
  isSubmitting?: boolean;
}

function previewNextIntervalDays(card: Flashcard, quality: number): number {
  if (quality < 3) {
    return 1;
  }
  if (card.repetitions === 0) {
    return 1;
  }
  if (card.repetitions === 1) {
    return 6;
  }
  return Math.max(1, Math.round(card.interval_days * card.ease_factor));
}

export function FlashcardCard({
  card,
  onRate,
  isSubmitting,
}: FlashcardCardProps) {
  const { t } = useTranslation();
  const { originLanguage, targetLanguage } = useLanguagePair();
  const [isFlipped, setIsFlipped] = useState(false);
  const [showSentenceTranslation, setShowSentenceTranslation] = useState(false);
  const [isPlayingAudio, setIsPlayingAudio] = useState(false);
  const cancelAudioRef = useRef<(() => void) | null>(null);

  const vocab = getFlashcardDisplayData(card);
  const genderBadge = getGenderBadge(vocab.gender);
  const cardLanguageCode = vocab.languageCode || targetLanguage?.code || "de";

  // Play pronunciation via server audio, dynamic neural TTS, or speech synthesis fallback with 5s timeout
  const playAudio = useCallback(async () => {
    if (cancelAudioRef.current) {
      cancelAudioRef.current();
    }

    setIsPlayingAudio(true);
    const cleanup = await playPronunciationAudio({
      url: vocab.pronunciationUrl,
      word: vocab.word,
      languageCode: cardLanguageCode,
      onStart: () => setIsPlayingAudio(true),
      onEnd: () => setIsPlayingAudio(false),
      onError: () => setIsPlayingAudio(false),
      t,
    });
    cancelAudioRef.current = cleanup;
  }, [vocab.pronunciationUrl, vocab.word, cardLanguageCode, t]);

  useEffect(
    () => () => {
      if (cancelAudioRef.current) {
        cancelAudioRef.current();
      }
    },
    []
  );

  const handleFlip = useCallback(() => {
    setIsFlipped((prev) => !prev);
  }, []);

  const handleRate = useCallback(
    (quality: number) => {
      if (isSubmitting) {
        return;
      }
      setIsFlipped(false);
      setShowSentenceTranslation(false);
      onRate(quality);
    },
    [isSubmitting, onRate]
  );

  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.ctrlKey || e.metaKey || e.altKey) {
        return;
      }
      if (isShortcutBlockedTarget(e.target)) {
        return;
      }
      if (e.code === "Space" || e.key === "Enter") {
        e.preventDefault();
        handleFlip();
        return;
      }
      if (e.key === "r" || e.key === "R") {
        e.preventDefault();
        playAudio();
        return;
      }
      const mappedQuality = isFlipped ? FLASHCARD_RATE_KEYS[e.key] : undefined;
      if (mappedQuality !== undefined) {
        e.preventDefault();
        handleRate(mappedQuality);
      }
    };

    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [isFlipped, handleFlip, handleRate, playAudio]);

  return (
    <div className="w-full max-w-xl mx-auto space-y-6">
      {/* 3D Flip Card Container */}
      <section
        aria-live="polite"
        aria-label={t("flashcards.title")}
        className="relative h-88 sm:h-96 w-full select-none perspective-1000"
      >
        <div
          className={`relative w-full h-full transition-transform duration-500 transform-style-3d rounded-2xl ${
            isFlipped ? "rotate-y-180" : ""
          }`}
        >
          {/* FRONT FACE */}
          <div
            aria-hidden={isFlipped}
            inert={isFlipped}
            className="absolute inset-0 w-full h-full backface-hidden bg-card border border-border rounded-2xl p-6 sm:p-8 flex flex-col justify-between items-center text-center shadow-xl hover:border-primary/40 transition-colors"
          >
            {/* Top Meta Bar */}
            <div className="w-full flex items-center justify-between">
              <div className="flex items-center gap-2">
                {genderBadge ? (
                  <span
                    className={`px-2.5 py-0.5 text-xs font-semibold rounded-md border ${genderBadge.className}`}
                  >
                    {genderBadge.label}
                  </span>
                ) : (
                  <span />
                )}
              </div>

              <div className="flex items-center gap-2">
                {vocab.partOfSpeech && (
                  <span className="text-xs uppercase tracking-wider text-muted-foreground font-semibold">
                    {vocab.partOfSpeech}
                  </span>
                )}
                <Button
                  type="button"
                  variant="ghost"
                  size="sm"
                  aria-label={t("flashcards.playPronunciation")}
                  title={t("flashcards.playPronunciation")}
                  onClick={(e) => {
                    e.stopPropagation();
                    playAudio();
                  }}
                  className={`size-8 p-0 rounded-full text-muted-foreground hover:text-primary hover:bg-accent cursor-pointer ${
                    isPlayingAudio ? "text-primary bg-primary/10" : ""
                  }`}
                >
                  <Volume2 className="size-4" />
                </Button>
              </div>
            </div>

            {/* Target Word Center Stage */}
            <button
              type="button"
              onClick={handleFlip}
              className="space-y-3 my-auto cursor-pointer p-4 rounded-2xl hover:bg-accent/60 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary"
            >
              <h2 className="text-3xl sm:text-4xl font-extrabold text-foreground tracking-tight">
                {vocab.word}
              </h2>
              <p className="text-xs text-muted-foreground font-medium">
                {t("flashcards.flipFrontPrompt", {
                  origin: originLanguage.name,
                })}
              </p>
            </button>

            {/* Bottom Flip Trigger */}
            <div className="w-full flex items-center justify-center">
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={(e) => {
                  e.stopPropagation();
                  handleFlip();
                }}
                className="gap-2 border-border text-foreground hover:bg-accent rounded-xl text-xs font-semibold cursor-pointer"
              >
                <RotateCw className="size-3.5" />
                <span>{t("flashcards.showAnswer")}</span>
                <kbd className="hidden sm:inline-block px-1.5 py-0.5 text-xs font-mono bg-muted border border-border rounded text-muted-foreground">
                  Space
                </kbd>
              </Button>
            </div>
          </div>

          {/* BACK FACE */}
          <div
            aria-hidden={!isFlipped}
            inert={!isFlipped}
            className="absolute inset-0 w-full h-full backface-hidden rotate-y-180 bg-card border border-sky-500/30 rounded-2xl p-6 sm:p-8 flex flex-col justify-between items-center text-center shadow-xl shadow-sky-500/5"
          >
            {/* Top Meta Bar */}
            <div className="w-full flex items-center justify-between border-b border-border pb-2.5">
              <div className="flex items-center gap-2">
                <span className="text-base font-bold text-foreground">
                  {vocab.word}
                </span>
                {genderBadge && (
                  <span
                    className={`px-2 py-0.5 text-xs font-semibold rounded border ${genderBadge.className}`}
                  >
                    {genderBadge.label}
                  </span>
                )}
              </div>

              <div className="flex items-center gap-2">
                {vocab.partOfSpeech && (
                  <span className="text-xs uppercase tracking-wider text-muted-foreground font-semibold">
                    {vocab.partOfSpeech}
                  </span>
                )}
                <Button
                  type="button"
                  variant="ghost"
                  size="sm"
                  aria-label={t("flashcards.playPronunciation")}
                  title={t("flashcards.playPronunciation")}
                  onClick={(e) => {
                    e.stopPropagation();
                    playAudio();
                  }}
                  className={`size-8 p-0 rounded-full text-muted-foreground hover:text-primary hover:bg-accent cursor-pointer ${
                    isPlayingAudio ? "text-primary bg-primary/10" : ""
                  }`}
                >
                  <Volume2 className="size-4" />
                </Button>
              </div>
            </div>

            {/* Translation & Example Center */}
            <div className="space-y-4 my-auto w-full max-w-md">
              <div>
                <span className="text-xs text-muted-foreground uppercase tracking-wider font-semibold block mb-1">
                  {t("flashcards.meaningLabel", {
                    origin: originLanguage.name,
                  })}
                </span>
                <p className="text-2xl sm:text-3xl font-extrabold text-primary">
                  {vocab.translation}
                </p>
              </div>

              {/* Example Sentence with Progressive Disclosure */}
              {vocab.exampleSentence && (
                <div className="p-3 bg-muted/60 border border-border rounded-xl text-left space-y-1.5">
                  <p className="text-xs sm:text-sm text-foreground italic font-medium leading-relaxed">
                    &ldquo;{vocab.exampleSentence}&rdquo;
                  </p>

                  {vocab.exampleTranslation && (
                    <div className="pt-1 border-t border-border flex items-center justify-between gap-2">
                      {showSentenceTranslation ? (
                        <p className="text-xs text-muted-foreground">
                          {vocab.exampleTranslation}
                        </p>
                      ) : (
                        <span className="text-xs text-muted-foreground italic">
                          ••••••••••••••••••
                        </span>
                      )}

                      <Button
                        type="button"
                        variant="ghost"
                        size="sm"
                        onClick={() =>
                          setShowSentenceTranslation(!showSentenceTranslation)
                        }
                        className="h-6 px-1.5 text-xs text-muted-foreground hover:text-foreground shrink-0 gap-1 cursor-pointer"
                      >
                        {showSentenceTranslation ? (
                          <>
                            <EyeOff className="size-3" />
                            <span>
                              {t("flashcards.hideExampleTranslation")}
                            </span>
                          </>
                        ) : (
                          <>
                            <Eye className="size-3" />
                            <span>
                              {t("flashcards.showExampleTranslation")}
                            </span>
                          </>
                        )}
                      </Button>
                    </div>
                  )}
                </div>
              )}
            </div>

            {/* Rate Prompt */}
            <div className="text-xs text-muted-foreground font-medium">
              {t("flashcards.ratePrompt")}
            </div>
          </div>
        </div>
      </section>

      {/* RATING CONTROLS: Revealed only after flipping */}
      {isFlipped ? (
        <div className="space-y-2 animate-in fade-in slide-in-from-bottom-2 duration-300">
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 sm:gap-3">
            <Button
              type="button"
              onClick={() => handleRate(0)}
              disabled={isSubmitting}
              className="flex flex-col min-h-12 py-2 px-3 bg-rose-500/15 border border-rose-500/30 text-rose-600 dark:text-rose-300 hover:bg-rose-600 hover:text-white transition-all rounded-xl cursor-pointer"
            >
              <div className="flex items-center gap-1.5">
                <span className="text-xs sm:text-sm font-bold">
                  {t("flashcards.again")}
                </span>
                <kbd className="text-xs font-mono px-1 py-0.5 bg-rose-500/20 rounded">
                  1
                </kbd>
              </div>
              <span className="text-xs opacity-80">
                {t("flashcards.againInterval")}
              </span>
            </Button>

            <Button
              type="button"
              onClick={() => handleRate(3)}
              disabled={isSubmitting}
              className="flex flex-col min-h-12 py-2 px-3 bg-amber-500/15 border border-amber-500/30 text-amber-700 dark:text-amber-300 hover:bg-amber-600 hover:text-white transition-all rounded-xl cursor-pointer"
            >
              <div className="flex items-center gap-1.5">
                <span className="text-xs sm:text-sm font-bold">
                  {t("flashcards.hard")}
                </span>
                <kbd className="text-xs font-mono px-1 py-0.5 bg-amber-500/20 rounded">
                  2
                </kbd>
              </div>
              <span className="text-xs opacity-80">
                {previewNextIntervalDays(card, 3) === 1
                  ? t("flashcards.hardInterval")
                  : t("flashcards.goodInterval", {
                      days: previewNextIntervalDays(card, 3),
                    })}
              </span>
            </Button>

            <Button
              type="button"
              onClick={() => handleRate(4)}
              disabled={isSubmitting}
              className="flex flex-col min-h-12 py-2 px-3 bg-sky-500/15 border border-sky-500/30 text-sky-700 dark:text-sky-300 hover:bg-sky-600 hover:text-white transition-all rounded-xl cursor-pointer"
            >
              <div className="flex items-center gap-1.5">
                <span className="text-xs sm:text-sm font-bold">
                  {t("flashcards.good")}
                </span>
                <kbd className="text-xs font-mono px-1 py-0.5 bg-sky-500/20 rounded">
                  3
                </kbd>
              </div>
              <span className="text-xs opacity-80">
                {previewNextIntervalDays(card, 4) === 1
                  ? t("flashcards.hardInterval")
                  : t("flashcards.goodInterval", {
                      days: previewNextIntervalDays(card, 4),
                    })}
              </span>
            </Button>

            <Button
              type="button"
              onClick={() => handleRate(5)}
              disabled={isSubmitting}
              className="flex flex-col min-h-12 py-2 px-3 bg-emerald-500/15 border border-emerald-500/30 text-emerald-700 dark:text-emerald-300 hover:bg-emerald-600 hover:text-white transition-all rounded-xl cursor-pointer"
            >
              <div className="flex items-center gap-1.5">
                <span className="text-xs sm:text-sm font-bold">
                  {t("flashcards.easy")}
                </span>
                <kbd className="text-xs font-mono px-1 py-0.5 bg-emerald-500/20 rounded">
                  4
                </kbd>
              </div>
              <span className="text-xs opacity-80">
                {previewNextIntervalDays(card, 5) === 1
                  ? t("flashcards.hardInterval")
                  : t("flashcards.easyInterval", {
                      days: previewNextIntervalDays(card, 5),
                    })}
              </span>
            </Button>
          </div>

          <p className="text-center text-xs text-muted-foreground font-mono">
            {t("flashcards.keyboardShortcutsHint")}
          </p>
        </div>
      ) : (
        <div className="flex items-center justify-center gap-2 text-xs text-muted-foreground">
          <span>{t("flashcards.clickToFlip")}</span>
        </div>
      )}
    </div>
  );
}
