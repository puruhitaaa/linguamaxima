import { Button } from "@linguamaxima/ui/components/button";
import {
  Popover,
  PopoverContent,
  PopoverTrigger,
} from "@linguamaxima/ui/components/popover";
import { useQuery } from "@tanstack/react-query";
import {
  Bookmark,
  Check,
  Loader2,
  MessageSquare,
  Play,
  Volume2,
} from "lucide-react";
import { memo, useCallback, useEffect, useMemo, useRef, useState } from "react";

import { api } from "../lib/api";
import { playPronunciationAudio } from "../lib/audio";
import { useTranslation } from "../lib/i18n";
import { useSaveFlashcard } from "../lib/queries";
import type { VocabularyItem, WordItem } from "../types/api";

const SPEAKER_LINE_REGEX = /^(?<speaker>[^:\n\r]{1,40}):\s*(?<text>[\s\S]+)$/u;

interface InteractiveStoryTextProps {
  content: string;
  contentTranslated?: string;
  originLanguageName?: string;
  targetLanguageCode?: string;
  showTranslation: boolean;
  vocabulary: VocabularyItem[];
  activeParagraphIndex?: number | null;
  activeWordIndex?: number | null;
  highlightWords?: boolean;
  highlightStoryItem?: boolean;
  isPlaying?: boolean;
  textSizeClass?: string;
  onWordClick?: (paragraphIndex: number, wordIndex: number) => void;
  onStoryItemClick?: (paragraphIndex: number) => void;
}

export const GENDER_BADGE_STYLE: Record<string, string> = {
  das: "bg-emerald-500/15 text-emerald-600 dark:text-emerald-300 border-emerald-500/30",
  der: "bg-sky-500/15 text-sky-600 dark:text-sky-300 border-sky-500/30",
  die: "bg-rose-500/15 text-rose-600 dark:text-rose-300 border-rose-500/30",
  el: "bg-sky-500/15 text-sky-600 dark:text-sky-300 border-sky-500/30",
  la: "bg-rose-500/15 text-rose-600 dark:text-rose-300 border-rose-500/30",
  le: "bg-sky-500/15 text-sky-600 dark:text-sky-300 border-sky-500/30",
  un: "bg-sky-500/15 text-sky-600 dark:text-sky-300 border-sky-500/30",
  une: "bg-rose-500/15 text-rose-600 dark:text-rose-300 border-rose-500/30",
  m: "bg-sky-500/15 text-sky-600 dark:text-sky-300 border-sky-500/30",
  f: "bg-rose-500/15 text-rose-600 dark:text-rose-300 border-rose-500/30",
  n: "bg-emerald-500/15 text-emerald-600 dark:text-emerald-300 border-emerald-500/30",
};

const SPEAKER_PALETTES = [
  {
    badge: "bg-sky-500/15 text-sky-600 dark:text-sky-300 border-sky-500/30",
    border: "border-sky-500/20 hover:border-sky-500/40",
    activeBorder:
      "border-sky-400 ring-2 ring-sky-500/40 shadow-[0_0_24px_rgba(56,189,248,0.22)] bg-card",
    avatarBg: "bg-sky-500/20 text-sky-600 dark:text-sky-300",
    indicator: "bg-sky-400",
  },
  {
    badge:
      "bg-purple-500/15 text-purple-600 dark:text-purple-300 border-purple-500/30",
    border: "border-purple-500/20 hover:border-purple-500/40",
    activeBorder:
      "border-purple-400 ring-2 ring-purple-500/40 shadow-[0_0_24px_rgba(192,132,252,0.22)] bg-card",
    avatarBg: "bg-purple-500/20 text-purple-600 dark:text-purple-300",
    indicator: "bg-purple-400",
  },
  {
    badge:
      "bg-emerald-500/15 text-emerald-600 dark:text-emerald-300 border-emerald-500/30",
    border: "border-emerald-500/20 hover:border-emerald-500/40",
    activeBorder:
      "border-emerald-400 ring-2 ring-emerald-500/40 shadow-[0_0_24px_rgba(52,211,153,0.22)] bg-card",
    avatarBg: "bg-emerald-500/20 text-emerald-600 dark:text-emerald-300",
    indicator: "bg-emerald-400",
  },
  {
    badge:
      "bg-amber-500/15 text-amber-600 dark:text-amber-300 border-amber-500/30",
    border: "border-amber-500/20 hover:border-amber-500/40",
    activeBorder:
      "border-amber-400 ring-2 ring-amber-500/40 shadow-[0_0_24px_rgba(251,191,36,0.22)] bg-neutral-900/80",
    avatarBg: "bg-amber-500/20 text-amber-300",
    indicator: "bg-amber-400",
  },
];

/**
 * Strips leading/trailing punctuation while preserving internal accents, umlauts, and hyphens.
 */
export function cleanWord(raw: string) {
  return raw.replaceAll(/^[^\p{L}\p{N}]+|[^\p{L}\p{N}]+$/gu, "");
}

function commonPrefixLength(a: string, b: string): number {
  const max = Math.min(a.length, b.length);
  let idx = 0;
  while (idx < max && a.codePointAt(idx) === b.codePointAt(idx)) {
    idx += 1;
  }
  return idx;
}

function resolveVocabItem(
  cleaned: string,
  vocabMap: Map<string, VocabularyItem>
): VocabularyItem | undefined {
  const lower = cleaned.toLowerCase();
  if (!lower) {
    return undefined;
  }
  const exact = vocabMap.get(lower);
  if (exact) {
    return exact;
  }
  if (lower.length < 4) {
    return undefined;
  }
  let bestMatch: VocabularyItem | undefined;
  let bestDiff = Number.POSITIVE_INFINITY;
  for (const [key, item] of vocabMap.entries()) {
    if (key.length < 4) {
      continue;
    }
    const prefixLen = commonPrefixLength(lower, key);
    const minStem = Math.max(4, Math.min(lower.length, key.length) - 2);
    const diff = Math.abs(lower.length - key.length);
    if (prefixLen >= minStem && diff <= 3 && diff < bestDiff) {
      bestDiff = diff;
      bestMatch = item;
    }
  }
  return bestMatch;
}

function PlainWordLookupDetails({
  hasFetchedLookup,
  isLookingUp,
  lookupWord,
  originLanguageName,
}: {
  hasFetchedLookup: boolean;
  isLookingUp: boolean;
  lookupWord: WordItem | null;
  originLanguageName?: string;
}) {
  const { t } = useTranslation();

  if (isLookingUp) {
    return (
      <div className="flex items-center gap-2 text-xs text-muted-foreground py-1">
        <Loader2 className="size-3.5 animate-spin text-primary" />
        <span>{t("story.lookupLoading")}</span>
      </div>
    );
  }

  if (lookupWord) {
    return (
      <div className="space-y-2">
        <div className="space-y-0.5">
          <span className="text-xs text-muted-foreground font-medium block">
            {t("story.translationLabel", {
              origin: originLanguageName || "",
            })}
          </span>
          <p className="text-sm font-bold text-primary">
            {lookupWord.translation}
          </p>
        </div>
        {lookupWord.example_sentence && (
          <p className="text-xs text-foreground italic bg-muted/60 p-2.5 rounded-xl border border-border">
            &ldquo;{lookupWord.example_sentence}&rdquo;
          </p>
        )}
      </div>
    );
  }

  if (hasFetchedLookup) {
    return (
      <p className="text-xs text-muted-foreground">{t("story.lookupEmpty")}</p>
    );
  }

  return null;
}

function PlainWordLookupPopover({
  cleanedWord,
  isActive,
  onClosePopover,
  onPlayFromHere,
  onPlayWord,
  originLanguageName,
  playingWord,
  rawWord,
  targetLanguageCode,
}: {
  cleanedWord: string;
  isActive: boolean;
  onClosePopover: () => void;
  onPlayFromHere?: () => void;
  onPlayWord: (url?: string | null, word?: string) => void;
  originLanguageName?: string;
  playingWord: string | null;
  rawWord: string;
  targetLanguageCode: string;
}) {
  const { t } = useTranslation();

  const { data: lookupWord = null, isLoading: isLookingUp } =
    useQuery<WordItem | null>({
      queryFn: async () => {
        const res = await api.getWords({
          lang: targetLanguageCode,
          page_size: 5,
          search: cleanedWord,
        });
        const lower = cleanedWord.toLowerCase();
        const exact = res.items.find(
          (item) => cleanWord(item.lemma).toLowerCase() === lower
        );
        const prefix = res.items.find((item) =>
          cleanWord(item.lemma).toLowerCase().startsWith(lower)
        );
        return exact ?? prefix ?? null;
      },
      queryKey: ["wordLookup", targetLanguageCode, cleanedWord.toLowerCase()],
      retry: false,
      staleTime: 5 * 60 * 1000,
    });

  const displayWord = lookupWord?.lemma || cleanedWord;
  const lookupGenderStyle = lookupWord?.gender
    ? GENDER_BADGE_STYLE[lookupWord.gender.toLowerCase()] ||
      "bg-muted text-muted-foreground border-border"
    : null;

  return (
    <span className="inline-block mr-1.5">
      <Popover
        open
        onOpenChange={(nextOpen) => {
          if (!nextOpen) {
            onClosePopover();
          }
        }}
      >
        <PopoverTrigger
          type="button"
          className={`inline-block rounded transition-all duration-150 text-left cursor-pointer outline-none focus-visible:ring-2 focus-visible:ring-primary ${
            isActive
              ? "bg-sky-400 text-neutral-950 font-bold px-1.5 py-0.5 shadow-md ring-2 ring-sky-300/90 scale-105"
              : "text-primary underline decoration-primary/40 underline-offset-4"
          }`}
        >
          {rawWord}
        </PopoverTrigger>
        <PopoverContent
          side="top"
          align="center"
          sideOffset={6}
          className="w-72 p-4 bg-popover/95 backdrop-blur-md border border-border text-popover-foreground shadow-2xl rounded-2xl space-y-3"
        >
          <div className="flex items-start justify-between gap-2 border-b border-border pb-2.5">
            <div className="space-y-0.5">
              <div className="flex items-center gap-2">
                <h4 className="text-base font-bold text-foreground">
                  {displayWord}
                </h4>
                {lookupWord?.gender && lookupGenderStyle && (
                  <span
                    className={`px-1.5 py-0.5 text-xs font-bold rounded-md border ${lookupGenderStyle}`}
                  >
                    {lookupWord.gender}
                  </span>
                )}
                <Button
                  type="button"
                  variant="ghost"
                  size="sm"
                  aria-label={t("flashcards.playPronunciation")}
                  title={t("flashcards.playPronunciation")}
                  onClick={() => onPlayWord(lookupWord?.audio_url, displayWord)}
                  className={`size-6 p-0 rounded-full text-muted-foreground hover:text-primary hover:bg-accent cursor-pointer ${
                    playingWord === displayWord
                      ? "text-primary bg-primary/10"
                      : ""
                  }`}
                >
                  <Volume2 className="size-3.5" />
                </Button>
              </div>
              {lookupWord?.part_of_speech && (
                <span className="text-xs uppercase tracking-wider text-muted-foreground font-semibold block">
                  {lookupWord.part_of_speech}
                </span>
              )}
            </div>
          </div>

          <PlainWordLookupDetails
            hasFetchedLookup={!isLookingUp}
            isLookingUp={isLookingUp}
            lookupWord={lookupWord}
            originLanguageName={originLanguageName}
          />

          {onPlayFromHere && (
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={onPlayFromHere}
              className="w-full text-xs font-semibold gap-1.5 h-8 rounded-xl border-border bg-muted/60 text-foreground hover:bg-accent cursor-pointer"
            >
              <Play className="size-3.5" />
              <span>{t("story.playFromHere")}</span>
            </Button>
          )}
        </PopoverContent>
      </Popover>
    </span>
  );
}

const StoryWordItem = memo(
  ({
    rawWord,
    cleanedWord,
    wordIndex,
    paragraphIndex,
    vocabItem,
    isActive,
    isPopoverOpen,
    originLanguageName,
    targetLanguageCode = "de",
    playingWord,
    onPlayWord,
    onSaveToDeck,
    isSavingFlashcard,
    onWordClick,
    onOpenPopover,
    onClosePopover,
  }: {
    cleanedWord: string;
    isActive: boolean;
    isPopoverOpen: boolean;
    isSavingFlashcard: boolean;
    onClosePopover: () => void;
    onOpenPopover: (wordKey: string) => void;
    onPlayWord: (url?: string | null, word?: string) => void;
    onSaveToDeck: (vocabId: number) => void;
    onWordClick?: (paragraphIndex: number, wordIndex: number) => void;
    originLanguageName?: string;
    paragraphIndex: number;
    playingWord: string | null;
    rawWord: string;
    targetLanguageCode?: string;
    vocabItem?: VocabularyItem;
    wordIndex: number;
  }) => {
    const { t } = useTranslation();
    const wordKey = `${paragraphIndex}-${wordIndex}`;

    if (!vocabItem) {
      if (!cleanedWord) {
        return <span className="inline-block mr-1.5">{rawWord}</span>;
      }

      if (!isPopoverOpen) {
        return (
          <span className="inline-block mr-1.5">
            <button
              type="button"
              onClick={() => onOpenPopover(wordKey)}
              className={`inline-block rounded transition-all duration-150 text-left cursor-pointer outline-none focus-visible:ring-2 focus-visible:ring-primary ${
                isActive
                  ? "bg-sky-400 text-neutral-950 font-bold px-1.5 py-0.5 shadow-md ring-2 ring-sky-300/90 scale-105"
                  : "hover:text-primary hover:underline hover:decoration-border underline-offset-4"
              }`}
            >
              {rawWord}
            </button>
          </span>
        );
      }

      return (
        <PlainWordLookupPopover
          cleanedWord={cleanedWord}
          isActive={isActive}
          onClosePopover={onClosePopover}
          onPlayFromHere={
            onWordClick
              ? () => {
                  onClosePopover();
                  onWordClick(paragraphIndex, wordIndex);
                }
              : undefined
          }
          onPlayWord={onPlayWord}
          originLanguageName={originLanguageName}
          playingWord={playingWord}
          rawWord={rawWord}
          targetLanguageCode={targetLanguageCode}
        />
      );
    }

    const vocabButtonClass = `inline rounded cursor-pointer transition-all outline-none focus-visible:ring-2 focus-visible:ring-primary focus-visible:ring-offset-1 focus-visible:ring-offset-background ${
      isActive
        ? "bg-sky-400 text-neutral-950 font-bold px-1.5 py-0.5 shadow-md ring-2 ring-sky-300/90 scale-105 underline decoration-neutral-950/70 decoration-2 underline-offset-4"
        : "px-1 py-0.5 font-semibold text-sky-600 dark:text-sky-300 underline decoration-sky-500/60 decoration-2 underline-offset-4 hover:text-sky-700 dark:hover:text-sky-200 hover:decoration-sky-400 hover:bg-sky-500/15"
    }`;

    if (!isPopoverOpen) {
      return (
        <span className="inline-block mr-1.5">
          <button
            type="button"
            onClick={() => onOpenPopover(wordKey)}
            className={vocabButtonClass}
          >
            {rawWord}
          </button>
        </span>
      );
    }

    return (
      <span className="inline-block mr-1.5">
        <Popover
          open
          onOpenChange={(nextOpen) => {
            if (!nextOpen) {
              onClosePopover();
            }
          }}
        >
          <PopoverTrigger type="button" className={vocabButtonClass}>
            {rawWord}
          </PopoverTrigger>
          <PopoverContent
            side="top"
            align="center"
            sideOffset={6}
            className="w-80 p-4 bg-popover/95 backdrop-blur-md border border-border text-popover-foreground shadow-2xl rounded-2xl space-y-3"
          >
            <div className="flex items-start justify-between gap-2 border-b border-border pb-2.5">
              <div className="space-y-0.5">
                <div className="flex items-center gap-2">
                  <h4 className="text-base font-bold text-foreground">
                    {vocabItem.word}
                  </h4>
                  {vocabItem.gender && (
                    <span
                      className={`px-1.5 py-0.5 text-xs font-bold rounded-md border ${
                        GENDER_BADGE_STYLE[vocabItem.gender.toLowerCase()] ||
                        "bg-muted text-muted-foreground border-border"
                      }`}
                    >
                      {vocabItem.gender}
                    </span>
                  )}
                  <Button
                    type="button"
                    variant="ghost"
                    size="sm"
                    aria-label={t("flashcards.playPronunciation")}
                    title={t("flashcards.playPronunciation")}
                    onClick={() =>
                      onPlayWord(vocabItem.pronunciation_url, vocabItem.word)
                    }
                    className={`size-6 p-0 rounded-full text-muted-foreground hover:text-primary hover:bg-accent cursor-pointer ${
                      playingWord === vocabItem.word
                        ? "text-primary bg-primary/10"
                        : ""
                    }`}
                  >
                    <Volume2 className="size-3.5" />
                  </Button>
                </div>
                {vocabItem.part_of_speech && (
                  <span className="text-xs uppercase tracking-wider text-muted-foreground font-semibold block">
                    {vocabItem.part_of_speech}
                  </span>
                )}
              </div>
            </div>

            <div className="space-y-1">
              <span className="text-xs text-muted-foreground font-medium block">
                {t("story.translationLabel", {
                  origin: originLanguageName || "",
                })}
              </span>
              <p className="text-sm font-bold text-primary">
                {vocabItem.translation}
              </p>
            </div>

            {vocabItem.example_sentence && (
              <div className="text-xs bg-muted/60 p-3 rounded-xl border border-border space-y-1">
                <p className="text-foreground font-medium italic">
                  &ldquo;{vocabItem.example_sentence}&rdquo;
                </p>
                {vocabItem.example_translation && (
                  <p className="text-muted-foreground">
                    {vocabItem.example_translation}
                  </p>
                )}
              </div>
            )}

            <Button
              size="sm"
              onClick={() => onSaveToDeck(vocabItem.id)}
              disabled={vocabItem.is_saved_as_flashcard || isSavingFlashcard}
              className={`w-full text-xs font-semibold gap-1.5 h-9 rounded-xl ${
                vocabItem.is_saved_as_flashcard
                  ? "bg-emerald-500/15 text-emerald-600 dark:text-emerald-400 border border-emerald-500/30"
                  : "bg-sky-600 hover:bg-sky-700 dark:bg-sky-500 dark:hover:bg-sky-600 text-white shadow-sm"
              }`}
            >
              {vocabItem.is_saved_as_flashcard ? (
                <>
                  <Check className="size-4" />
                  <span>{t("story.savedInDeck")}</span>
                </>
              ) : (
                <>
                  <Bookmark className="size-4" />
                  <span>{t("story.saveToFlashcards")}</span>
                </>
              )}
            </Button>
          </PopoverContent>
        </Popover>
      </span>
    );
  }
);
StoryWordItem.displayName = "StoryWordItem";

interface StoryToken {
  cleaned: string;
  rawWord: string;
  vocabItem?: VocabularyItem;
}

interface DialogueCardProps {
  activeWordIndex: number | null;
  activeWordKeyForPara: string | null;
  highlightWords: boolean;
  onClosePopover: () => void;
  onOpenPopover: (wordKey: string) => void;
  onPlayWord: (url?: string | null, word?: string) => void;
  onSaveToDeck: (vocabId: number) => void;
  onStoryItemClick?: (pIdx: number) => void;
  onWordClick?: (paragraphIndex: number, wordIndex: number) => void;
  originLanguageName?: string;
  paragraphIndex: number;
  playingWord: string | null;
  savingVocabId: number | null;
  shouldHighlightOutline: boolean;
  showTranslation: boolean;
  speakerIdx: number;
  speakerName: string;
  targetLanguageCode: string;
  textSizeClass: string;
  tokens: StoryToken[];
  transText?: string;
}

const DialogueStoryCard = memo(
  ({
    activeWordIndex,
    activeWordKeyForPara,
    highlightWords,
    onClosePopover,
    onOpenPopover,
    onPlayWord,
    onSaveToDeck,
    onStoryItemClick,
    onWordClick,
    originLanguageName,
    paragraphIndex,
    playingWord,
    savingVocabId,
    shouldHighlightOutline,
    showTranslation,
    speakerIdx,
    speakerName,
    targetLanguageCode,
    textSizeClass,
    tokens,
    transText,
  }: DialogueCardProps) => {
    const { t } = useTranslation();
    const palette = SPEAKER_PALETTES[speakerIdx % SPEAKER_PALETTES.length] ??
      SPEAKER_PALETTES[0] ?? {
        badge: "bg-sky-500/15 text-sky-600 dark:text-sky-300 border-sky-500/30",
        border: "border-sky-500/20 hover:border-sky-500/40",
        activeBorder: "border-sky-400 ring-2 ring-sky-500/40 bg-card",
        avatarBg: "bg-sky-500/20 text-sky-600 dark:text-sky-300",
        indicator: "bg-sky-400",
      };

    const cardBorderClass = shouldHighlightOutline
      ? palette.activeBorder
      : `${palette.border} bg-card/60`;

    return (
      <div
        className={`p-5 sm:p-7 rounded-3xl border transition-all duration-300 space-y-3.5 shadow-sm relative ${cardBorderClass}`}
      >
        <div className="flex items-center justify-between gap-3">
          <div className="flex items-center gap-2.5">
            <div
              className={`size-7 rounded-full flex items-center justify-center font-bold text-xs ${palette.avatarBg} ${
                shouldHighlightOutline ? "ring-2 ring-sky-400/80" : ""
              }`}
            >
              {speakerName.charAt(0).toUpperCase()}
            </div>
            <span
              className={`px-2.5 py-0.5 text-xs font-bold rounded-lg border ${palette.badge}`}
            >
              {speakerName}
            </span>

            {shouldHighlightOutline && (
              <span className="inline-flex items-center gap-1 text-[11px] font-bold text-sky-600 dark:text-sky-300 bg-sky-500/15 border border-sky-400/40 px-2.5 py-0.5 rounded-full">
                <Volume2 className="size-3" />
                <span>{t("story.dictatingIndicator")}</span>
              </span>
            )}
          </div>

          <div className="flex items-center gap-2">
            {onStoryItemClick && (
              <Button
                type="button"
                variant="ghost"
                size="sm"
                aria-label={t("story.clickToPlaySection")}
                title={t("story.clickToPlaySection")}
                onClick={() => onStoryItemClick(paragraphIndex)}
                className="size-7 p-0 rounded-full text-muted-foreground hover:text-primary hover:bg-accent cursor-pointer"
              >
                <Volume2 className="size-3.5" />
              </Button>
            )}
            <div className="flex items-center gap-1 text-xs text-muted-foreground">
              <MessageSquare className="size-3.5" />
              <span>{t("story.turnLabel", { turn: paragraphIndex + 1 })}</span>
            </div>
          </div>
        </div>

        <p
          className={`${textSizeClass} font-normal leading-loose tracking-wide text-foreground selection:bg-primary/30 selection:text-foreground pl-1`}
        >
          {tokens.map((token, wIdx) => {
            const wordKey = `${paragraphIndex}-${wIdx}`;
            return (
              <StoryWordItem
                key={wordKey}
                rawWord={token.rawWord}
                cleanedWord={token.cleaned}
                wordIndex={wIdx}
                paragraphIndex={paragraphIndex}
                vocabItem={token.vocabItem}
                isActive={highlightWords && activeWordIndex === wIdx}
                isPopoverOpen={activeWordKeyForPara === wordKey}
                originLanguageName={originLanguageName}
                targetLanguageCode={targetLanguageCode}
                playingWord={playingWord}
                onPlayWord={onPlayWord}
                onSaveToDeck={onSaveToDeck}
                isSavingFlashcard={savingVocabId === token.vocabItem?.id}
                onWordClick={onWordClick}
                onOpenPopover={onOpenPopover}
                onClosePopover={onClosePopover}
              />
            );
          })}
        </p>

        {showTranslation && transText && (
          <div className="pt-2.5 border-t border-border text-sm sm:text-base text-muted-foreground leading-relaxed italic bg-muted/50 p-3.5 rounded-2xl border border-border">
            <span className="text-xs uppercase tracking-wider text-primary font-bold block not-italic mb-1">
              {speakerName} ({originLanguageName || "Translation"}):
            </span>
            <p>{transText}</p>
          </div>
        )}
      </div>
    );
  }
);
DialogueStoryCard.displayName = "DialogueStoryCard";

interface MonologueCardProps {
  activeWordIndex: number | null;
  activeWordKeyForPara: string | null;
  highlightWords: boolean;
  onClosePopover: () => void;
  onOpenPopover: (wordKey: string) => void;
  onPlayWord: (url?: string | null, word?: string) => void;
  onSaveToDeck: (vocabId: number) => void;
  onStoryItemClick?: (pIdx: number) => void;
  onWordClick?: (paragraphIndex: number, wordIndex: number) => void;
  originLanguageName?: string;
  paragraphIndex: number;
  playingWord: string | null;
  savingVocabId: number | null;
  shouldHighlightOutline: boolean;
  showTranslation: boolean;
  targetLanguageCode: string;
  textSizeClass: string;
  tokens: StoryToken[];
  transText?: string;
}

const MonologueStoryCard = memo(
  ({
    activeWordIndex,
    activeWordKeyForPara,
    highlightWords,
    onClosePopover,
    onOpenPopover,
    onPlayWord,
    onSaveToDeck,
    onStoryItemClick,
    onWordClick,
    originLanguageName,
    paragraphIndex,
    playingWord,
    savingVocabId,
    shouldHighlightOutline,
    showTranslation,
    targetLanguageCode,
    textSizeClass,
    tokens,
    transText,
  }: MonologueCardProps) => {
    const { t } = useTranslation();
    const monoBorderClass = shouldHighlightOutline
      ? "border-sky-400 ring-2 ring-sky-500/40 shadow-[0_0_24px_rgba(56,189,248,0.22)] bg-card"
      : "border-border hover:border-primary/40 bg-card/50";

    return (
      <div
        className={`p-6 sm:p-8 rounded-3xl border transition-all duration-300 space-y-4 shadow-sm relative ${monoBorderClass}`}
      >
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            {shouldHighlightOutline && (
              <span className="inline-flex items-center gap-1 text-[11px] font-bold text-sky-600 dark:text-sky-300 bg-sky-500/15 border border-sky-400/40 px-2.5 py-0.5 rounded-full">
                <Volume2 className="size-3" />
                <span>{t("story.dictatingIndicator")}</span>
              </span>
            )}
          </div>

          {onStoryItemClick && (
            <Button
              type="button"
              variant="ghost"
              size="sm"
              aria-label={t("story.clickToPlaySection")}
              title={t("story.clickToPlaySection")}
              onClick={() => onStoryItemClick(paragraphIndex)}
              className="size-7 p-0 rounded-full text-muted-foreground hover:text-primary hover:bg-accent cursor-pointer ml-auto"
            >
              <Volume2 className="size-3.5" />
            </Button>
          )}
        </div>

        <p
          className={`${textSizeClass} font-normal leading-loose tracking-wide text-foreground selection:bg-primary/30 selection:text-foreground`}
        >
          {tokens.map((token, wIdx) => {
            const wordKey = `${paragraphIndex}-${wIdx}`;
            return (
              <StoryWordItem
                key={wordKey}
                rawWord={token.rawWord}
                cleanedWord={token.cleaned}
                wordIndex={wIdx}
                paragraphIndex={paragraphIndex}
                vocabItem={token.vocabItem}
                isActive={highlightWords && activeWordIndex === wIdx}
                isPopoverOpen={activeWordKeyForPara === wordKey}
                originLanguageName={originLanguageName}
                targetLanguageCode={targetLanguageCode}
                playingWord={playingWord}
                onPlayWord={onPlayWord}
                onSaveToDeck={onSaveToDeck}
                isSavingFlashcard={savingVocabId === token.vocabItem?.id}
                onWordClick={onWordClick}
                onOpenPopover={onOpenPopover}
                onClosePopover={onClosePopover}
              />
            );
          })}
        </p>

        {showTranslation && transText && (
          <div className="pt-3 border-t border-border text-sm sm:text-base text-muted-foreground leading-relaxed italic bg-muted/50 p-4 rounded-2xl border border-border">
            <span className="text-xs uppercase tracking-wider text-primary font-bold block not-italic mb-1.5">
              {t("story.parallelTranslationHeader", {
                origin: originLanguageName || "",
              })}
            </span>
            <p>{transText}</p>
          </div>
        )}
      </div>
    );
  }
);
MonologueStoryCard.displayName = "MonologueStoryCard";

export function InteractiveStoryText({
  content,
  contentTranslated,
  originLanguageName,
  targetLanguageCode = "de",
  showTranslation,
  vocabulary,
  activeParagraphIndex = null,
  activeWordIndex = null,
  highlightWords = true,
  highlightStoryItem = true,
  isPlaying = false,
  textSizeClass = "text-lg sm:text-xl",
  onWordClick,
  onStoryItemClick,
}: InteractiveStoryTextProps) {
  const { t } = useTranslation();
  const saveFlashcardMutation = useSaveFlashcard();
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

  const vocabMap = useMemo(() => {
    const map = new Map<string, VocabularyItem>();
    for (const v of vocabulary) {
      map.set(cleanWord(v.word).toLowerCase(), v);
    }
    return map;
  }, [vocabulary]);

  const paragraphs = useMemo(
    () => content.split("\n\n").filter((p) => p.trim().length > 0),
    [content]
  );
  const translatedParagraphs = useMemo(
    () =>
      contentTranslated
        ? contentTranslated.split("\n\n").filter((p) => p.trim().length > 0)
        : [],
    [contentTranslated]
  );

  const speakerIndexMap = useMemo(() => {
    const map = new Map<string, number>();
    let count = 0;
    for (const para of paragraphs) {
      const match = para.match(SPEAKER_LINE_REGEX);
      if (match?.groups?.speaker) {
        const speaker = match.groups.speaker.trim();
        if (!map.has(speaker)) {
          map.set(speaker, count);
          count += 1;
        }
      }
    }
    return map;
  }, [paragraphs]);

  const [activeWordKey, setActiveWordKey] = useState<string | null>(null);
  const saveFlashcardMutate = saveFlashcardMutation.mutate;
  const savingVocabId = saveFlashcardMutation.isPending
    ? (saveFlashcardMutation.variables ?? null)
    : null;

  const handleSaveToDeck = useCallback(
    (vocabId: number) => {
      saveFlashcardMutate(vocabId);
    },
    [saveFlashcardMutate]
  );

  const handleOpenPopover = useCallback((wordKey: string) => {
    setActiveWordKey(wordKey);
  }, []);

  const handleClosePopover = useCallback(() => {
    setActiveWordKey(null);
  }, []);

  const tokenizedParagraphs = useMemo(
    () =>
      paragraphs.map((para, pIdx) => {
        const speakerMatch = para.match(SPEAKER_LINE_REGEX);
        const speakerName = speakerMatch?.groups?.speaker?.trim();
        const spokenText = speakerMatch?.groups?.text?.trim() ?? para.trim();
        const tokens: StoryToken[] = spokenText
          .split(/\s+/u)
          .filter((w) => w.length > 0)
          .map((rawWord) => {
            const cleaned = cleanWord(rawWord);
            return {
              cleaned,
              rawWord,
              vocabItem: resolveVocabItem(cleaned, vocabMap),
            };
          });

        const transPara = translatedParagraphs[pIdx];
        const transMatch = speakerName
          ? transPara?.match(SPEAKER_LINE_REGEX)
          : null;
        const transText =
          speakerName && transMatch?.groups?.text
            ? transMatch.groups.text.trim()
            : transPara;

        return {
          pIdx,
          speakerName,
          tokens,
          transText,
        };
      }),
    [paragraphs, translatedParagraphs, vocabMap]
  );

  return (
    <article className="space-y-6 sm:space-y-8 font-sans leading-relaxed text-foreground">
      {tokenizedParagraphs.map(({ pIdx, speakerName, tokens, transText }) => {
        const isItemActive =
          activeParagraphIndex === pIdx &&
          (isPlaying || activeParagraphIndex !== null);
        const shouldHighlightOutline = isItemActive && highlightStoryItem;
        const activeWordIndexForPara =
          highlightWords && activeParagraphIndex === pIdx
            ? activeWordIndex
            : null;
        const activeWordKeyForPara = activeWordKey?.startsWith(`${pIdx}-`)
          ? activeWordKey
          : null;

        if (speakerName) {
          const speakerIdx = speakerIndexMap.get(speakerName) ?? 0;

          return (
            <DialogueStoryCard
              key={pIdx}
              paragraphIndex={pIdx}
              speakerName={speakerName}
              speakerIdx={speakerIdx}
              tokens={tokens}
              transText={transText}
              shouldHighlightOutline={shouldHighlightOutline}
              showTranslation={showTranslation}
              originLanguageName={originLanguageName}
              targetLanguageCode={targetLanguageCode}
              textSizeClass={textSizeClass}
              highlightWords={highlightWords}
              activeWordIndex={activeWordIndexForPara}
              activeWordKeyForPara={activeWordKeyForPara}
              playingWord={playingWord}
              savingVocabId={savingVocabId}
              onOpenPopover={handleOpenPopover}
              onClosePopover={handleClosePopover}
              onPlayWord={playWord}
              onSaveToDeck={handleSaveToDeck}
              onWordClick={onWordClick}
              onStoryItemClick={onStoryItemClick}
            />
          );
        }

        return (
          <MonologueStoryCard
            key={pIdx}
            paragraphIndex={pIdx}
            tokens={tokens}
            transText={transText}
            shouldHighlightOutline={shouldHighlightOutline}
            showTranslation={showTranslation}
            originLanguageName={originLanguageName}
            targetLanguageCode={targetLanguageCode}
            textSizeClass={textSizeClass}
            highlightWords={highlightWords}
            activeWordIndex={activeWordIndexForPara}
            activeWordKeyForPara={activeWordKeyForPara}
            playingWord={playingWord}
            savingVocabId={savingVocabId}
            onOpenPopover={handleOpenPopover}
            onClosePopover={handleClosePopover}
            onPlayWord={playWord}
            onSaveToDeck={handleSaveToDeck}
            onWordClick={onWordClick}
            onStoryItemClick={onStoryItemClick}
          />
        );
      })}
    </article>
  );
}
