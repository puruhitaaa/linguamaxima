import { Badge } from "@linguamaxima/ui/components/badge";
import { Button, buttonVariants } from "@linguamaxima/ui/components/button";
import { Input } from "@linguamaxima/ui/components/input";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@linguamaxima/ui/components/select";
import { Skeleton } from "@linguamaxima/ui/components/skeleton";
import { cn } from "@linguamaxima/ui/lib/utils";
import { Link, createFileRoute, useNavigate } from "@tanstack/react-router";
import {
  BookA,
  BookOpen,
  Check,
  Globe,
  Layers,
  Loader2,
  Mic,
  RotateCcw,
  Search,
  Sparkles,
  Volume2,
  X,
} from "lucide-react";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { toast } from "sonner";
import { z } from "zod";

import { playPronunciationAudio } from "../lib/audio";
import type { TranslationKey } from "../lib/i18n";
import { useTranslation } from "../lib/i18n";
import { useLanguagePair } from "../lib/language-context";
import {
  useInfiniteWords,
  useLanguages,
  useSaveWordFlashcard,
  useWordFilters,
} from "../lib/queries";
import type {
  CEFRLevel,
  Language,
  WordFilterMeta,
  WordItem,
} from "../types/api";

const wordsSearchSchema = z.object({
  lang: z.string().optional().default(""),
  level: z.string().optional().default("all"),
  pos: z.string().optional().default("all"),
  search: z.string().optional().default(""),
});

export const Route = createFileRoute("/words")({
  component: WordsExplorerComponent,
  head: () => ({
    meta: [
      { title: "Vocabulary Dictionary — LinguaMaxima" },
      {
        name: "description",
        content:
          "Browse CEFR-graded vocabulary, listen to pronunciations, and save words to flashcards.",
      },
    ],
  }),
  validateSearch: (search: Record<string, unknown>) => {
    const parsed = wordsSearchSchema.safeParse(search);
    return parsed.success
      ? parsed.data
      : { lang: "", level: "all", pos: "all", search: "" };
  },
});

const POS_CATEGORIES: readonly { key: string; labelKey: TranslationKey }[] = [
  { key: "all", labelKey: "dictionary.allPos" },
  { key: "noun", labelKey: "dictionary.noun" },
  { key: "verb", labelKey: "dictionary.verb" },
  { key: "adjective", labelKey: "dictionary.adjective" },
  { key: "adverb", labelKey: "dictionary.adverb" },
  { key: "pronoun", labelKey: "dictionary.pronoun" },
  { key: "article", labelKey: "dictionary.article" },
  { key: "preposition", labelKey: "dictionary.preposition" },
  { key: "conjunction", labelKey: "dictionary.conjunction" },
  { key: "particle", labelKey: "dictionary.particle" },
  { key: "numeral", labelKey: "dictionary.numeral" },
  { key: "interjection", labelKey: "dictionary.interjection" },
  { key: "phrase", labelKey: "dictionary.phrase" },
  { key: "affix", labelKey: "dictionary.affix" },
];

const RAW_POS_LABEL_MAP: Record<string, TranslationKey> = {
  adjective: "dictionary.adjective",
  adnominal: "dictionary.adjective",
  adverb: "dictionary.adverb",
  affix: "dictionary.affix",
  article: "dictionary.article",
  classifier: "dictionary.numeral",
  conjunction: "dictionary.conjunction",
  counter: "dictionary.numeral",
  det: "dictionary.article",
  idiom: "dictionary.phrase",
  infix: "dictionary.affix",
  interfix: "dictionary.affix",
  interjection: "dictionary.interjection",
  intj: "dictionary.interjection",
  noun: "dictionary.noun",
  num: "dictionary.numeral",
  numeral: "dictionary.numeral",
  particle: "dictionary.particle",
  postp: "dictionary.preposition",
  prefix: "dictionary.affix",
  prep_phrase: "dictionary.preposition",
  preposition: "dictionary.preposition",
  phrase: "dictionary.phrase",
  pron: "dictionary.pronoun",
  pronoun: "dictionary.pronoun",
  proverb: "dictionary.phrase",
  suffix: "dictionary.affix",
  verb: "dictionary.verb",
};

const CEFR_LEVEL_COLORS: Record<CEFRLevel, string> = {
  A1: "bg-emerald-500/15 text-emerald-600 dark:text-emerald-400 border-emerald-500/30",
  A2: "bg-teal-500/15 text-teal-600 dark:text-teal-400 border-teal-500/30",
  B1: "bg-amber-500/15 text-amber-600 dark:text-amber-400 border-amber-500/30",
  B2: "bg-orange-500/15 text-orange-600 dark:text-orange-400 border-orange-500/30",
  C1: "bg-purple-500/15 text-purple-600 dark:text-purple-400 border-purple-500/30",
  C2: "bg-rose-500/15 text-rose-600 dark:text-rose-400 border-rose-500/30",
};

interface HeroSectionProps {
  activeLangCode: string;
  frameworkLabel: string;
  languages?: Language[];
  onLanguageChange: (langCode: string) => void;
  totalWords?: number;
}

function WordsHeroSection({
  activeLangCode,
  frameworkLabel,
  languages,
  onLanguageChange,
  totalWords,
}: HeroSectionProps) {
  const { t } = useTranslation();
  const { getLanguageFlag } = useLanguagePair();

  return (
    <div className="relative overflow-hidden rounded-3xl bg-gradient-to-r from-sky-500/10 via-card to-card border border-border p-6 sm:p-8">
      <div className="relative z-10 flex flex-col md:flex-row md:items-center justify-between gap-6">
        <div className="space-y-3.5 max-w-2xl">
          <div className="inline-flex items-center gap-2 px-3.5 py-1.5 rounded-full bg-sky-500/10 border border-sky-500/20 text-sky-600 dark:text-sky-400 text-xs font-semibold">
            <Sparkles className="size-3.5" />
            <span>{t("dictionary.badge")}</span>
            <span className="text-muted-foreground">•</span>
            <span>
              {t("dictionary.nativeFrameworkBadge", {
                framework: frameworkLabel,
              })}
            </span>
          </div>
          <h1 className="text-2xl sm:text-3xl font-extrabold text-foreground tracking-tight flex items-center gap-2.5">
            <BookA className="size-7 sm:size-8 text-sky-600 dark:text-sky-400 shrink-0" />
            <span>{t("dictionary.title")}</span>
          </h1>
          <p className="text-sm text-muted-foreground leading-relaxed">
            {t("dictionary.subtitle")}
          </p>
        </div>

        <div className="flex flex-col sm:flex-row md:flex-col lg:flex-row items-stretch sm:items-center gap-3 shrink-0">
          <div className="flex items-center gap-2 bg-background/80 border border-border rounded-2xl p-2 shadow-sm">
            <span className="text-xs font-semibold text-muted-foreground pl-2 flex items-center gap-1.5 shrink-0">
              <Globe className="size-3.5 text-muted-foreground" />
              <span>{t("common.target")}:</span>
            </span>
            <Select
              value={activeLangCode}
              onValueChange={(val) => val && onLanguageChange(val)}
            >
              <SelectTrigger
                aria-label="Select Target Language"
                className="bg-card text-foreground text-xs sm:text-sm font-bold h-9 px-3 rounded-xl border-border min-w-[160px]"
              >
                <SelectValue />
              </SelectTrigger>
              <SelectContent className="rounded-xl">
                {languages?.map((langItem) => (
                  <SelectItem
                    key={langItem.code}
                    value={langItem.code}
                    className="text-xs sm:text-sm font-medium cursor-pointer"
                  >
                    {getLanguageFlag(langItem.code)} {langItem.name} (
                    {langItem.code.toUpperCase()})
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>

          {typeof totalWords === "number" && totalWords > 0 && (
            <div className="flex items-center gap-2 px-3.5 py-2.5 rounded-2xl bg-background/80 border border-border text-foreground/85 text-xs font-medium">
              <BookOpen className="size-4 text-sky-600 dark:text-sky-400 shrink-0" />
              <span>
                <strong className="text-foreground font-bold">
                  {totalWords.toLocaleString()}
                </strong>{" "}
                {t("common.words").toLowerCase()}
              </span>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}

interface WordCardItemProps {
  activeLangCode: string;
  isPlaying: boolean;
  isSelectedForSpeaking: boolean;
  onPlayAudio: (word: WordItem) => void;
  onSaveFlashcard: (wordId: number) => void;
  onToggleSpeakingSelect: (wordId: number) => void;
  isSaving: boolean;
  word: WordItem;
}

function WordCardItem({
  activeLangCode,
  isPlaying,
  isSelectedForSpeaking,
  onPlayAudio,
  onSaveFlashcard,
  onToggleSpeakingSelect,
  isSaving,
  word,
}: WordCardItemProps) {
  const { t } = useTranslation();
  const { getLanguageFlag } = useLanguagePair();
  const levelColor =
    CEFR_LEVEL_COLORS[word.normalized_level] ??
    "bg-muted text-muted-foreground border-border";

  const posTranslationKey =
    RAW_POS_LABEL_MAP[word.part_of_speech.toLowerCase()];
  const posLabel = posTranslationKey
    ? t(posTranslationKey)
    : word.part_of_speech;

  return (
    <div className="group flex flex-col justify-between rounded-2xl bg-card/80 border border-border hover:border-ring/50 p-5 transition-all shadow-sm hover:shadow-lg hover:shadow-sky-500/5 hover:bg-card">
      <div className="space-y-3.5">
        <div className="flex items-start justify-between gap-3">
          <div className="space-y-1 min-w-0">
            <div className="flex items-center gap-2 flex-wrap">
              <span className="text-lg sm:text-xl font-extrabold text-foreground tracking-tight">
                {word.lemma}
              </span>
              {word.gender && (
                <span className="text-xs px-2 py-0.5 rounded-md bg-muted text-foreground/80 font-semibold border border-border">
                  {word.gender}
                </span>
              )}
            </div>
            {word.phonetic && (
              <div className="text-xs font-mono text-muted-foreground">
                /{word.phonetic}/
              </div>
            )}
          </div>

          <div className="flex items-center gap-1.5 shrink-0">
            <button
              type="button"
              onClick={() => onPlayAudio(word)}
              disabled={isPlaying}
              className="flex items-center justify-center size-8 rounded-xl bg-muted hover:bg-sky-500/20 text-muted-foreground hover:text-sky-600 dark:hover:text-sky-400 border border-border transition-colors cursor-pointer"
              title={t("dictionary.listenPronunciation")}
              aria-label={`Listen to ${word.lemma}`}
            >
              <Volume2
                className={`size-4 ${
                  isPlaying
                    ? "text-sky-600 dark:text-sky-400 animate-pulse"
                    : ""
                }`}
              />
            </button>
            <Badge
              variant="outline"
              className={`text-[11px] font-bold px-2.5 py-0.5 rounded-lg border ${levelColor}`}
            >
              {word.native_level || word.normalized_level}
            </Badge>
          </div>
        </div>

        <div className="space-y-1.5">
          <div className="inline-flex items-center px-2 py-0.5 rounded-md bg-muted text-foreground/80 text-[11px] font-medium uppercase tracking-wider border border-border">
            {posLabel}
          </div>
          <p className="text-sm font-semibold text-foreground leading-snug">
            {word.translation}
          </p>
          {word.definition && (
            <p className="text-xs text-muted-foreground leading-relaxed italic line-clamp-2">
              {word.definition}
            </p>
          )}
        </div>

        {word.example_sentence && (
          <div className="mt-3 pt-3 border-t border-border/60 space-y-1.5 rounded-xl bg-muted/50 border border-border p-3">
            <span className="text-[10px] font-bold uppercase tracking-wider text-muted-foreground flex items-center gap-1">
              <span>{getLanguageFlag(activeLangCode)}</span>
              <span>{t("dictionary.exampleLabel")}</span>
            </span>
            <p className="text-xs text-foreground/90 font-medium leading-relaxed">
              {word.example_sentence}
            </p>
            {word.example_translation && (
              <p className="text-xs text-muted-foreground leading-relaxed">
                {word.example_translation}
              </p>
            )}
          </div>
        )}
      </div>

      <div className="mt-4 pt-3 border-t border-border/60 flex items-center justify-between gap-2">
        <Button
          type="button"
          size="sm"
          variant="outline"
          disabled={word.is_saved_as_flashcard || isSaving}
          onClick={() => onSaveFlashcard(word.id)}
          className={`flex-1 h-9 rounded-xl text-xs font-bold transition-all flex items-center justify-center gap-1.5 cursor-pointer ${
            word.is_saved_as_flashcard
              ? "bg-emerald-500/15 text-emerald-600 dark:text-emerald-400 border-emerald-500/30 cursor-default"
              : ""
          }`}
        >
          {word.is_saved_as_flashcard ? (
            <>
              <Check className="size-3.5 text-emerald-600 dark:text-emerald-400" />
              <span>{t("dictionary.savedInDeck")}</span>
            </>
          ) : (
            <>
              <Layers className="size-3.5 text-sky-600 dark:text-sky-400" />
              <span>{t("dictionary.saveToFlashcards")}</span>
            </>
          )}
        </Button>

        <Button
          type="button"
          size="sm"
          variant="outline"
          aria-pressed={isSelectedForSpeaking}
          aria-label={`Select ${word.lemma} for speaking practice`}
          title="Add to Speaking Practice"
          onClick={() => onToggleSpeakingSelect(word.id)}
          className={`h-9 px-2.5 rounded-xl text-xs font-semibold gap-1 shrink-0 cursor-pointer transition-colors ${
            isSelectedForSpeaking
              ? "bg-indigo-500/15 border-indigo-500/40 text-indigo-700 dark:text-indigo-300"
              : "text-muted-foreground hover:text-foreground"
          }`}
        >
          <Mic className="size-3.5" />
          <span className="sr-only sm:not-sr-only">
            {isSelectedForSpeaking ? "Selected" : "Speak"}
          </span>
        </Button>
      </div>
    </div>
  );
}

interface FilterBarProps {
  filterMeta?: WordFilterMeta;
  level: string;
  onLevelChange: (lvl: string) => void;
  onPosChange: (pos: string) => void;
  onReset: () => void;
  onSearchChange: (s: string) => void;
  pos: string;
  search: string;
  searchInput: string;
}

function WordFiltersBar({
  filterMeta,
  level,
  onLevelChange,
  onPosChange,
  onReset,
  onSearchChange,
  pos,
  search,
  searchInput,
}: FilterBarProps) {
  const { t } = useTranslation();
  const hasActiveFilters = level !== "all" || pos !== "all" || search !== "";

  const visiblePosCategories = useMemo(() => {
    if (!filterMeta?.parts_of_speech) {
      return POS_CATEGORIES;
    }
    return POS_CATEGORIES.filter(({ key }) => {
      if (key === "all" || pos === key) {
        return true;
      }
      const countMeta = filterMeta.parts_of_speech.find((p) => p.key === key);
      return Boolean(countMeta && countMeta.count > 0);
    });
  }, [filterMeta, pos]);

  return (
    <div className="space-y-4">
      {/* Top filter row: Search bar & Reset */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div className="relative w-full sm:max-w-md">
          <Search className="absolute left-3 top-1/2 -translate-y-1/2 size-4 text-muted-foreground pointer-events-none" />
          <Input
            type="text"
            placeholder={t("dictionary.searchPlaceholder")}
            value={searchInput}
            onChange={(e) => onSearchChange(e.target.value)}
            className="pl-9 pr-8 h-9 text-xs bg-card border-border rounded-xl"
          />
          {searchInput && (
            <button
              type="button"
              onClick={() => onSearchChange("")}
              className="absolute right-2.5 top-1/2 -translate-y-1/2 text-muted-foreground hover:text-foreground p-0.5 cursor-pointer"
              aria-label="Clear search"
            >
              <X className="size-3.5" />
            </button>
          )}
        </div>

        {hasActiveFilters && (
          <Button
            variant="outline"
            size="sm"
            onClick={onReset}
            className="self-start sm:self-auto h-9 px-3.5 rounded-xl shrink-0 flex items-center gap-1.5 text-xs font-semibold cursor-pointer"
          >
            <RotateCcw className="size-3.5" />
            <span>{t("dictionary.resetFilters")}</span>
          </Button>
        )}
      </div>

      {/* CEFR Level filter row */}
      <div className="space-y-1.5">
        <div className="overflow-x-auto max-w-full -mx-4 px-4 sm:mx-0 sm:px-0 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden min-w-0">
          <div className="flex items-center gap-1.5 w-max sm:w-auto pb-0.5">
            <button
              type="button"
              onClick={() => onLevelChange("all")}
              className={`px-3.5 py-1.5 text-xs font-bold rounded-xl transition-all border shrink-0 whitespace-nowrap cursor-pointer ${
                level === "all"
                  ? "bg-muted border-border text-foreground shadow-sm"
                  : "bg-card border-border text-muted-foreground hover:text-foreground"
              }`}
            >
              {t("dictionary.allLevels")}
            </button>

            {filterMeta?.levels.map((lvl) => {
              const isActive = level === lvl.key;
              return (
                <button
                  key={lvl.key}
                  type="button"
                  onClick={() => onLevelChange(lvl.key)}
                  className={`flex items-center gap-1.5 px-3.5 py-1.5 rounded-xl text-xs font-bold transition-all border shrink-0 whitespace-nowrap cursor-pointer ${
                    isActive
                      ? "bg-muted border-border text-foreground shadow-sm"
                      : "bg-card border-border text-muted-foreground hover:text-foreground"
                  }`}
                >
                  <span>{lvl.label}</span>
                  {lvl.count > 0 && (
                    <span
                      className={`text-[10px] px-1.5 py-0.2 rounded-full font-medium ${
                        isActive
                          ? "bg-background/80 text-foreground"
                          : "bg-muted text-muted-foreground"
                      }`}
                    >
                      {lvl.count}
                    </span>
                  )}
                </button>
              );
            })}
          </div>
        </div>
      </div>

      {/* Part of speech filter pills */}
      <div className="space-y-1.5">
        <div className="overflow-x-auto max-w-full -mx-4 px-4 sm:mx-0 sm:px-0 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
          <div className="flex items-center gap-2 text-xs w-max sm:w-auto pb-1 sm:pb-0">
            {visiblePosCategories.map(({ key, labelKey }) => {
              const isActive = pos === key;
              const countMeta = filterMeta?.parts_of_speech.find(
                (p) => p.key === key
              );

              return (
                <button
                  key={key}
                  type="button"
                  onClick={() => onPosChange(key)}
                  className={`flex items-center gap-1.5 px-3.5 py-1.5 rounded-full font-medium transition-colors shrink-0 whitespace-nowrap cursor-pointer ${
                    isActive
                      ? "bg-foreground text-background font-semibold"
                      : "bg-card text-muted-foreground hover:text-foreground hover:bg-muted border border-border"
                  }`}
                >
                  <span>{t(labelKey)}</span>
                  {countMeta && countMeta.count > 0 && (
                    <span
                      className={`text-[10px] px-1.5 py-0.2 rounded-full font-semibold ${
                        isActive
                          ? "bg-background/20 text-background"
                          : "bg-muted text-muted-foreground"
                      }`}
                    >
                      {countMeta.count}
                    </span>
                  )}
                </button>
              );
            })}
          </div>
        </div>
      </div>
    </div>
  );
}

function WordsEmptyState({ onReset }: { onReset: () => void }) {
  const { t } = useTranslation();
  return (
    <div className="text-center py-16 px-4 rounded-2xl bg-card/50 border border-border space-y-4 max-w-md mx-auto">
      <div className="size-12 rounded-full bg-sky-500/10 text-sky-600 dark:text-sky-400 flex items-center justify-center mx-auto">
        <BookOpen className="size-6" />
      </div>
      <div className="space-y-1">
        <h2 className="text-lg font-bold text-foreground">
          {t("dictionary.emptyTitle")}
        </h2>
        <p className="text-xs text-muted-foreground leading-relaxed">
          {t("dictionary.emptyDesc")}
        </p>
      </div>
      <Button
        variant="outline"
        size="sm"
        onClick={onReset}
        className="text-xs rounded-xl cursor-pointer"
      >
        <RotateCcw className="size-3.5 mr-1.5" />
        <span>{t("dictionary.resetFilters")}</span>
      </Button>
    </div>
  );
}

interface WordsGridProps {
  activeLangCode: string;
  isLoading: boolean;
  onPlayAudio: (word: WordItem) => void;
  onReset: () => void;
  onSaveFlashcard: (id: number) => void;
  onToggleSpeakingSelect: (id: number) => void;
  playingWordId: number | null;
  savingWordId: number | null;
  selectedWordIds: number[];
  words: WordItem[];
}

function WordsGrid({
  activeLangCode,
  isLoading,
  onPlayAudio,
  onReset,
  onSaveFlashcard,
  onToggleSpeakingSelect,
  playingWordId,
  savingWordId,
  selectedWordIds,
  words,
}: WordsGridProps) {
  if (isLoading) {
    return (
      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
        {Array.from({ length: 9 }).map((_, i) => (
          <Skeleton key={i} className="h-64 rounded-2xl" />
        ))}
      </div>
    );
  }

  if (words.length === 0) {
    return <WordsEmptyState onReset={onReset} />;
  }

  return (
    <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
      {words.map((word) => (
        <WordCardItem
          key={word.id}
          activeLangCode={activeLangCode}
          isPlaying={playingWordId === word.id}
          isSelectedForSpeaking={selectedWordIds.includes(word.id)}
          onPlayAudio={onPlayAudio}
          onSaveFlashcard={onSaveFlashcard}
          onToggleSpeakingSelect={onToggleSpeakingSelect}
          isSaving={savingWordId === word.id}
          word={word}
        />
      ))}
    </div>
  );
}

function SelectedWordsSpeakingTray({
  ctaLabel,
  level,
  onClear,
  selectedWordIds,
}: {
  ctaLabel: string;
  level: string;
  onClear: () => void;
  selectedWordIds: number[];
}) {
  if (selectedWordIds.length === 0) {
    return null;
  }

  return (
    <div className="fixed bottom-4 inset-x-0 z-40 px-4 flex justify-center pointer-events-none">
      <div className="pointer-events-auto max-w-xl w-full p-3.5 rounded-2xl bg-card/95 border border-indigo-500/50 shadow-2xl backdrop-blur-xl flex flex-wrap items-center justify-between gap-3 ring-1 ring-indigo-500/20">
        <div className="flex items-center gap-2 text-xs font-semibold text-foreground">
          <Mic className="size-4 text-indigo-500 shrink-0" />
          <span>
            {selectedWordIds.length} word
            {selectedWordIds.length === 1 ? "" : "s"} selected for Speaking
          </span>
        </div>

        <div className="flex items-center gap-2">
          <Button
            type="button"
            variant="outline"
            size="sm"
            onClick={onClear}
            className="h-8 text-xs px-3 rounded-xl cursor-pointer"
          >
            Clear
          </Button>
          <Link
            to="/speak"
            search={{
              level: (level === "all" ? "B1" : level) as CEFRLevel,
              source: "words",
              words: selectedWordIds.join(","),
            }}
            className={cn(
              buttonVariants({ size: "sm" }),
              "h-8 bg-indigo-500 hover:bg-indigo-600 text-white font-semibold text-xs px-4 gap-1.5 rounded-xl shadow-md shadow-indigo-500/20"
            )}
          >
            <Mic className="size-3.5" />
            <span>{ctaLabel}</span>
          </Link>
        </div>
      </div>
    </div>
  );
}

function WordsExplorerComponent() {
  const { lang, level, pos, search } = Route.useSearch();
  const navigate = useNavigate({ from: Route.fullPath });
  const { t } = useTranslation();
  const { targetLanguage } = useLanguagePair();
  const { data: languages } = useLanguages();

  const activeLangCode = lang || targetLanguage.code || "de";
  const [searchInput, setSearchInput] = useState(search);
  const [playingWordId, setPlayingWordId] = useState<number | null>(null);
  const [selectedWordIds, setSelectedWordIds] = useState<number[]>([]);
  const cancelAudioRef = useRef<(() => void) | null>(null);

  useEffect(() => {
    setSearchInput(search);
  }, [search]);

  useEffect(
    () => () => {
      if (cancelAudioRef.current) {
        cancelAudioRef.current();
      }
    },
    []
  );

  useEffect(() => {
    const timer = setTimeout(() => {
      if (searchInput !== search) {
        navigate({
          replace: true,
          search: (prev) => ({
            ...prev,
            search: searchInput,
          }),
        });
      }
    }, 300);
    return () => clearTimeout(timer);
  }, [searchInput, search, navigate]);

  const {
    data: infiniteData,
    fetchNextPage,
    hasNextPage,
    isFetchingNextPage,
    isLoading,
  } = useInfiniteWords({
    lang: activeLangCode,
    level: level === "all" ? undefined : level,
    page_size: 24,
    pos: pos === "all" ? undefined : pos,
    search: search || undefined,
  });

  const allWords = useMemo(() => {
    if (!infiniteData?.pages) {
      return [];
    }
    const seen = new Set<number>();
    const items: WordItem[] = [];
    for (const page of infiniteData.pages) {
      for (const item of page.items) {
        if (!seen.has(item.id)) {
          seen.add(item.id);
          items.push(item);
        }
      }
    }
    return items;
  }, [infiniteData]);

  const totalWordsCount = infiniteData?.pages[0]?.total ?? 0;

  const { data: filterMeta } = useWordFilters(activeLangCode);
  const saveWordFlashcard = useSaveWordFlashcard();

  const loadMoreRef = useRef<HTMLDivElement | null>(null);

  // When filters change, reset window scroll to top so lower sentinel is not prematurely triggered
  useEffect(() => {
    window.scrollTo({ behavior: "instant", top: 0 });
  }, [activeLangCode, level, pos, search]);

  useEffect(() => {
    const sentinel = loadMoreRef.current;
    if (!sentinel) {
      return;
    }

    const observer = new IntersectionObserver(
      (entries) => {
        const [first] = entries;
        if (
          first?.isIntersecting &&
          hasNextPage &&
          !isFetchingNextPage &&
          !isLoading
        ) {
          fetchNextPage();
        }
      },
      {
        root: null,
        rootMargin: "300px",
        threshold: 0.1,
      }
    );

    observer.observe(sentinel);

    return () => {
      observer.unobserve(sentinel);
    };
  }, [hasNextPage, isFetchingNextPage, isLoading, fetchNextPage]);

  const handleLanguageChange = useCallback(
    (newLangCode: string) => {
      setSelectedWordIds([]);
      navigate({
        search: (prev) => ({
          ...prev,
          lang: newLangCode,
          level: "all",
          pos: "all",
        }),
      });
    },
    [navigate]
  );

  const handleToggleSpeakingSelect = useCallback((wordId: number) => {
    setSelectedWordIds((prev) => {
      if (prev.includes(wordId)) {
        return prev.filter((id) => id !== wordId);
      }
      if (prev.length >= 10) {
        toast.info("You can select up to 10 words per speaking session.");
        return prev;
      }
      return [...prev, wordId];
    });
  }, []);

  const handleLevelChange = useCallback(
    (newLevel: string) => {
      navigate({
        replace: true,
        search: (prev) => ({ ...prev, level: newLevel }),
      });
    },
    [navigate]
  );

  const handlePosChange = useCallback(
    (newPos: string) => {
      navigate({
        replace: true,
        search: (prev) => ({ ...prev, pos: newPos }),
      });
    },
    [navigate]
  );

  const handleResetFilters = useCallback(() => {
    setSearchInput("");
    navigate({
      replace: true,
      search: () => ({
        lang: activeLangCode,
        level: "all",
        pos: "all",
        search: "",
      }),
    });
  }, [activeLangCode, navigate]);

  const handlePlayAudio = useCallback(
    async (word: WordItem) => {
      if (cancelAudioRef.current) {
        cancelAudioRef.current();
      }

      setPlayingWordId(word.id);
      try {
        const cleanup = await playPronunciationAudio({
          languageCode: activeLangCode,
          onError: () => setPlayingWordId(null),
          onEnd: () => setPlayingWordId(null),
          onStart: () => setPlayingWordId(word.id),
          t,
          url: word.audio_url || undefined,
          word: word.lemma,
        });
        cancelAudioRef.current = cleanup;
      } catch {
        toast.error(t("common.networkError"));
        setPlayingWordId(null);
      }
    },
    [activeLangCode, t]
  );

  const currentLanguageName = useMemo(() => {
    const found = languages?.find((l) => l.code === activeLangCode);
    return found?.name || activeLangCode.toUpperCase();
  }, [languages, activeLangCode]);

  const frameworkLabel = useMemo(() => {
    const fw = filterMeta?.proficiency_framework || "cefr";
    return fw.toUpperCase();
  }, [filterMeta]);

  return (
    <div className="min-h-screen bg-background text-foreground">
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-8 space-y-8">
        <WordsHeroSection
          activeLangCode={activeLangCode}
          frameworkLabel={frameworkLabel}
          languages={languages}
          onLanguageChange={handleLanguageChange}
          totalWords={filterMeta?.total_words}
        />

        <WordFiltersBar
          filterMeta={filterMeta}
          level={level}
          onLevelChange={handleLevelChange}
          onPosChange={handlePosChange}
          onReset={handleResetFilters}
          onSearchChange={setSearchInput}
          pos={pos}
          search={search}
          searchInput={searchInput}
        />

        <div className="flex items-center justify-between text-xs sm:text-sm text-muted-foreground font-medium px-1">
          <span>
            {t("dictionary.showingCount", {
              count: allWords.length,
              language: currentLanguageName,
              total: totalWordsCount,
            })}
          </span>
          {totalWordsCount > 0 && (
            <span className="text-xs text-muted-foreground font-medium">
              {Math.min(
                100,
                Math.round((allWords.length / totalWordsCount) * 100)
              )}
              %
            </span>
          )}
        </div>

        <WordsGrid
          activeLangCode={activeLangCode}
          isLoading={isLoading}
          onPlayAudio={handlePlayAudio}
          onReset={handleResetFilters}
          onSaveFlashcard={(id) => saveWordFlashcard.mutate(id)}
          onToggleSpeakingSelect={handleToggleSpeakingSelect}
          savingWordId={
            saveWordFlashcard.isPending
              ? (saveWordFlashcard.variables ?? null)
              : null
          }
          selectedWordIds={selectedWordIds}
          playingWordId={playingWordId}
          words={allWords}
        />

        {/* Infinite scroll sentinel and status */}
        <div
          ref={loadMoreRef}
          className="py-8 flex flex-col items-center justify-center gap-3 min-h-16"
        >
          {isFetchingNextPage && (
            <div className="flex items-center gap-2.5 text-xs font-semibold text-sky-600 dark:text-sky-400 bg-sky-500/10 border border-sky-500/20 px-4 py-2.5 rounded-full animate-pulse shadow-sm">
              <Loader2 className="size-4 animate-spin text-sky-600 dark:text-sky-400" />
              <span>{t("dictionary.loadingMore")}</span>
            </div>
          )}

          {!isFetchingNextPage && hasNextPage && (
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={() => fetchNextPage()}
              className="rounded-xl text-xs h-9 px-4 cursor-pointer"
            >
              {t("dictionary.loadMore")}
            </Button>
          )}

          {!hasNextPage && allWords.length > 0 && !isLoading && (
            <div className="flex items-center gap-2 text-xs text-muted-foreground font-medium py-2 px-3.5 rounded-full bg-card border border-border">
              <Check className="size-3.5 text-emerald-500" />
              <span>
                {t("dictionary.allLoaded", {
                  total: totalWordsCount.toLocaleString(),
                })}
              </span>
            </div>
          )}
        </div>
      </div>

      <SelectedWordsSpeakingTray
        ctaLabel={t("speaking.practiceSpeakingCta")}
        level={level}
        onClear={() => setSelectedWordIds([])}
        selectedWordIds={selectedWordIds}
      />
    </div>
  );
}
