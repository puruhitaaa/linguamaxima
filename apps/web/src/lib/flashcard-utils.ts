import type { Flashcard } from "@/types/api";

export interface FlashcardDisplayData {
  word: string;
  translation: string;
  partOfSpeech: string | null;
  gender: string | null;
  phonetic: string | null;
  exampleSentence: string | null;
  exampleTranslation: string | null;
  pronunciationUrl: string | null;
  sourceType: "story" | "dictionary" | "journey" | "snapshot";
  languageCode: string | null;
}

function fromVocabularyCard(card: Flashcard): FlashcardDisplayData {
  const vocab = card.vocabulary;
  if (!vocab) {
    throw new Error("Expected vocabulary payload");
  }
  return {
    exampleSentence: vocab.example_sentence ?? null,
    exampleTranslation: vocab.example_translation ?? null,
    gender: vocab.gender ?? null,
    languageCode:
      vocab.story_language_code ?? card.target_language_code ?? null,
    partOfSpeech: vocab.part_of_speech ?? null,
    phonetic: null,
    pronunciationUrl: vocab.pronunciation_url ?? null,
    sourceType: "story",
    translation: vocab.translation,
    word: vocab.word,
  };
}

function fromDictionaryWordCard(card: Flashcard): FlashcardDisplayData {
  const dictWord = card.word;
  if (!dictWord) {
    throw new Error("Expected dictionary word payload");
  }
  return {
    exampleSentence: dictWord.example_sentence ?? null,
    exampleTranslation: dictWord.example_translation ?? null,
    gender: dictWord.gender ?? null,
    languageCode: card.target_language_code ?? null,
    partOfSpeech: dictWord.part_of_speech ?? null,
    phonetic: dictWord.phonetic ?? null,
    pronunciationUrl: dictWord.audio_url ?? null,
    sourceType: "dictionary",
    translation: dictWord.translation,
    word: dictWord.lemma,
  };
}

function fromJourneyVocabCard(card: Flashcard): FlashcardDisplayData {
  const journeyVocab = card.journey_vocabulary;
  if (!journeyVocab) {
    throw new Error("Expected journey vocabulary payload");
  }
  return {
    exampleSentence: journeyVocab.example_sentence ?? null,
    exampleTranslation: journeyVocab.example_translation ?? null,
    gender: journeyVocab.gender ?? null,
    languageCode: card.target_language_code ?? null,
    partOfSpeech: journeyVocab.part_of_speech ?? null,
    phonetic: journeyVocab.phonetic ?? null,
    pronunciationUrl: journeyVocab.pronunciation_url ?? null,
    sourceType: "journey",
    translation: journeyVocab.translation,
    word: journeyVocab.word,
  };
}

function fromSnapshotCard(card: Flashcard): FlashcardDisplayData {
  const meta = card.snapshot_meta ?? {};
  return {
    exampleSentence: meta.example_sentence ?? null,
    exampleTranslation: meta.example_translation ?? null,
    gender: meta.gender ?? null,
    languageCode: card.target_language_code ?? null,
    partOfSpeech: meta.part_of_speech ?? null,
    phonetic: meta.phonetic ?? null,
    pronunciationUrl: meta.pronunciation_url ?? null,
    sourceType: "snapshot",
    translation: card.snapshot_translation ?? "",
    word: card.snapshot_word ?? "",
  };
}

/**
 * Normalizes vocabulary, dictionary word, journey vocabulary, and decoupled snapshot fields
 * into a single display model for flashcard cards and lists.
 */
export function getFlashcardDisplayData(card: Flashcard): FlashcardDisplayData {
  if (card.vocabulary) {
    return fromVocabularyCard(card);
  }
  if (card.word) {
    return fromDictionaryWordCard(card);
  }
  if (card.journey_vocabulary) {
    return fromJourneyVocabCard(card);
  }
  return fromSnapshotCard(card);
}

export interface GenderBadgeStyle {
  label: string;
  className: string;
}

/** Maps grammatical gender tokens to semantic color badge styles. */
export function getGenderBadge(
  gender?: string | null
): GenderBadgeStyle | null {
  if (!gender) {
    return null;
  }
  const normalized = gender.toLowerCase().trim();
  if (["der", "el", "le", "masculine", "m", "masc"].includes(normalized)) {
    return {
      label: gender,
      className:
        "bg-sky-500/15 text-sky-600 dark:text-sky-400 border-sky-500/30",
    };
  }
  if (["die", "la", "feminine", "f", "fem"].includes(normalized)) {
    return {
      label: gender,
      className:
        "bg-rose-500/15 text-rose-600 dark:text-rose-400 border-rose-500/30",
    };
  }
  if (["das", "lo", "neuter", "n", "neut"].includes(normalized)) {
    return {
      label: gender,
      className:
        "bg-emerald-500/15 text-emerald-600 dark:text-emerald-400 border-emerald-500/30",
    };
  }
  return {
    label: gender,
    className: "bg-muted text-muted-foreground border-border",
  };
}
