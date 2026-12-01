import { Badge } from "@linguamaxima/ui/components/badge";
import { Button } from "@linguamaxima/ui/components/button";
import {
  Popover,
  PopoverContent,
  PopoverTrigger,
} from "@linguamaxima/ui/components/popover";
import {
  Tabs,
  TabsContent,
  TabsList,
  TabsTrigger,
} from "@linguamaxima/ui/components/tabs";
import { CheckCircle2, Eye, EyeOff, Sparkles, Volume2 } from "lucide-react";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";

import { playPronunciationAudio } from "../../lib/audio";
import { getGenderBadge } from "../../lib/flashcard-utils";
import { useTranslation } from "../../lib/i18n";
import type {
  SpeakingWordBank,
  VocabUsedItem,
  WordBankItem,
} from "../../types/api";

interface SpeakingWordBankProps {
  targetLanguageCode: string;
  vocabUsed?: VocabUsedItem[];
  wordBank: SpeakingWordBank;
}

const EMPTY_VOCAB_USED: VocabUsedItem[] = [];

type PosTabKey = "verbs" | "nouns" | "adjectives" | "connectors";

function WordChipPopover({
  guidedMode,
  item,
  matchedForm,
  playingWord,
  onPlayWord,
  variantsLabel,
}: {
  guidedMode: boolean;
  item: WordBankItem;
  matchedForm?: string;
  playingWord: string | null;
  onPlayWord: (text: string) => void;
  variantsLabel: string;
}) {
  const genderBadge = getGenderBadge(item.gender);
  const isActivated = Boolean(matchedForm);
  const isPlaying = playingWord === item.word;

  return (
    <Popover>
      <PopoverTrigger
        type="button"
        className={`group flex flex-col items-start gap-1 rounded-xl border px-3 py-2.5 text-left transition-all cursor-pointer w-full ${
          isActivated
            ? "border-emerald-500/50 bg-emerald-500/10 ring-1 ring-emerald-500/30"
            : "border-border bg-background/80 hover:border-sky-500/40 hover:bg-muted/60"
        }`}
      >
        <div className="flex items-center justify-between gap-2 w-full">
          <div className="flex items-center gap-1.5 flex-wrap min-w-0">
            {genderBadge && (
              <span
                className={`px-1.5 py-0.2 text-[10px] font-bold rounded border ${genderBadge.className}`}
              >
                {genderBadge.label}
              </span>
            )}
            <span className="text-sm font-bold text-foreground truncate">
              {item.word}
            </span>
          </div>

          <div className="flex items-center gap-1 shrink-0">
            {isActivated && (
              <CheckCircle2
                className="size-3.5 text-emerald-600 dark:text-emerald-400"
                aria-label="Used in speaking"
              />
            )}
            {item.variants.length > 0 && (
              <Badge
                variant="outline"
                className="text-[10px] px-1.5 py-0 h-4 border-border text-muted-foreground"
              >
                +{item.variants.length}
              </Badge>
            )}
          </div>
        </div>

        {guidedMode && (
          <span className="text-xs text-muted-foreground line-clamp-1">
            {item.translation}
          </span>
        )}

        {matchedForm &&
          matchedForm.toLowerCase() !== item.word.toLowerCase() && (
            <span className="text-[10px] font-semibold text-emerald-700 dark:text-emerald-300">
              Used: &ldquo;{matchedForm}&rdquo;
            </span>
          )}
      </PopoverTrigger>

      <PopoverContent className="w-80 p-3.5 space-y-3 rounded-2xl border border-border bg-popover text-popover-foreground shadow-xl">
        <div className="flex items-start justify-between gap-2 border-b border-border pb-2.5">
          <div className="space-y-0.5 min-w-0">
            <div className="flex items-center gap-1.5 flex-wrap">
              {genderBadge && (
                <span
                  className={`px-1.5 py-0.5 text-[10px] font-bold rounded border ${genderBadge.className}`}
                >
                  {genderBadge.label}
                </span>
              )}
              <span className="text-base font-extrabold text-foreground">
                {item.word}
              </span>
              {item.phonetic && (
                <span className="text-xs font-mono text-muted-foreground">
                  /{item.phonetic}/
                </span>
              )}
            </div>
            <p className="text-xs font-semibold text-sky-600 dark:text-sky-400">
              {item.translation}
            </p>
          </div>

          <Button
            type="button"
            size="icon"
            variant="ghost"
            aria-label={`Play pronunciation for ${item.word}`}
            onClick={() => onPlayWord(item.word)}
            className={`size-8 rounded-lg shrink-0 cursor-pointer ${
              isPlaying
                ? "text-sky-600 dark:text-sky-400 bg-sky-500/15"
                : "text-muted-foreground hover:text-foreground"
            }`}
          >
            <Volume2 className="size-4" />
          </Button>
        </div>

        {item.variants.length > 0 && (
          <div className="space-y-1.5">
            <span className="text-[10px] font-bold uppercase tracking-wider text-muted-foreground block">
              {variantsLabel}
            </span>
            <div className="flex flex-wrap gap-1.5">
              {item.variants.map((variant) => (
                <button
                  key={variant}
                  type="button"
                  onClick={() => onPlayWord(variant)}
                  className="inline-flex items-center gap-1 rounded-lg border border-border bg-muted/60 hover:bg-sky-500/15 hover:border-sky-500/40 px-2 py-1 text-xs font-medium text-foreground transition-colors cursor-pointer"
                >
                  <span>{variant}</span>
                  <Volume2 className="size-3 text-muted-foreground" />
                </button>
              ))}
            </div>
            {item.variant_hint && (
              <p className="text-[11px] text-muted-foreground leading-relaxed">
                {item.variant_hint}
              </p>
            )}
          </div>
        )}

        {item.example_sentence && (
          <div className="rounded-xl bg-muted/50 border border-border p-2.5 space-y-1">
            <p className="text-xs font-medium text-foreground">
              &ldquo;{item.example_sentence}&rdquo;
            </p>
            {item.example_translation && (
              <p className="text-[11px] text-muted-foreground">
                {item.example_translation}
              </p>
            )}
          </div>
        )}
      </PopoverContent>
    </Popover>
  );
}

export function SpeakingWordBankPanel({
  targetLanguageCode,
  vocabUsed = EMPTY_VOCAB_USED,
  wordBank,
}: SpeakingWordBankProps) {
  const { t } = useTranslation();
  const [guidedMode, setGuidedMode] = useState(true);
  const [activePos, setActivePos] = useState<PosTabKey>("verbs");
  const [playingWord, setPlayingWord] = useState<string | null>(null);
  const cancelAudioRef = useRef<(() => void) | null>(null);

  useEffect(
    () => () => {
      cancelAudioRef.current?.();
    },
    []
  );

  const handlePlayWord = useCallback(
    async (text: string) => {
      cancelAudioRef.current?.();
      setPlayingWord(text);
      const cleanup = await playPronunciationAudio({
        languageCode: targetLanguageCode,
        onEnd: () => setPlayingWord(null),
        onError: () => setPlayingWord(null),
        t,
        word: text,
      });
      cancelAudioRef.current = cleanup;
    },
    [targetLanguageCode, t]
  );

  const matchedMap = useMemo(() => {
    const map = new Map<string, string>();
    for (const item of vocabUsed) {
      map.set(item.word.trim().toLowerCase(), item.matched_form);
    }
    return map;
  }, [vocabUsed]);

  const buckets: {
    items: WordBankItem[];
    key: PosTabKey;
    label: string;
  }[] = [
    { items: wordBank.verbs, key: "verbs", label: t("speaking.verbsTab") },
    { items: wordBank.nouns, key: "nouns", label: t("speaking.nounsTab") },
    {
      items: wordBank.adjectives,
      key: "adjectives",
      label: t("speaking.adjectivesTab"),
    },
    {
      items: wordBank.connectors,
      key: "connectors",
      label: t("speaking.connectorsTab"),
    },
  ];

  const totalItems =
    wordBank.verbs.length +
    wordBank.nouns.length +
    wordBank.adjectives.length +
    wordBank.connectors.length;

  return (
    <div className="rounded-2xl border border-border bg-card/80 p-5 space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <Sparkles className="size-4 text-sky-600 dark:text-sky-400" />
          <h3 className="text-sm font-bold text-foreground">
            {t("speaking.wordBankTitle")}
          </h3>
          <Badge variant="outline" className="text-[11px]">
            {totalItems}
          </Badge>
        </div>

        <Button
          type="button"
          variant="outline"
          size="sm"
          onClick={() => setGuidedMode((prev) => !prev)}
          className="h-8 gap-1.5 text-xs rounded-xl cursor-pointer"
        >
          {guidedMode ? (
            <>
              <EyeOff className="size-3.5" />
              <span>{t("speaking.challengeMode")}</span>
            </>
          ) : (
            <>
              <Eye className="size-3.5" />
              <span>{t("speaking.guidedMode")}</span>
            </>
          )}
        </Button>
      </div>

      <Tabs
        value={activePos}
        onValueChange={(val) => setActivePos(val as PosTabKey)}
        className="space-y-3"
      >
        <div className="overflow-x-auto max-w-full [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
          <TabsList className="bg-muted/70 border border-border p-1 rounded-xl h-auto w-max sm:w-auto">
            {buckets.map((bucket) => (
              <TabsTrigger
                key={bucket.key}
                value={bucket.key}
                className="text-xs font-semibold px-3 py-1.5 rounded-lg gap-1.5 cursor-pointer"
              >
                <span>{bucket.label}</span>
                <span className="text-[10px] px-1.5 py-0.2 rounded-full bg-background/80 text-muted-foreground">
                  {bucket.items.length}
                </span>
              </TabsTrigger>
            ))}
          </TabsList>
        </div>

        {buckets.map((bucket) => (
          <TabsContent
            key={bucket.key}
            value={bucket.key}
            className="outline-none"
          >
            {bucket.items.length > 0 ? (
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                {bucket.items.map((item) => (
                  <WordChipPopover
                    key={`${bucket.key}-${item.word}`}
                    item={item}
                    guidedMode={guidedMode}
                    matchedForm={matchedMap.get(item.word.trim().toLowerCase())}
                    playingWord={playingWord}
                    onPlayWord={handlePlayWord}
                    variantsLabel={t("speaking.variantsLabel")}
                  />
                ))}
              </div>
            ) : (
              <p className="text-xs text-muted-foreground py-4 text-center">
                No items in this category for the current prompt.
              </p>
            )}
          </TabsContent>
        ))}
      </Tabs>
    </div>
  );
}
