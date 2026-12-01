import { en } from "./dictionaries/en";
import type { TranslationDictionary } from "./types";

export const DICTIONARIES: Record<string, TranslationDictionary> = {
  en,
};

const pendingLoads = new Map<string, Promise<TranslationDictionary>>();
export const dictionaryListeners = new Set<() => void>();

export function normalizeLocale(locale = "en"): string {
  return locale.toLowerCase().trim().split("-")[0] || "en";
}

async function importLocale(code: string): Promise<TranslationDictionary> {
  switch (code) {
    case "de": {
      const mod = await import("./dictionaries/de");
      return mod.de;
    }
    case "es": {
      const mod = await import("./dictionaries/es");
      return mod.es;
    }
    case "fr": {
      const mod = await import("./dictionaries/fr");
      return mod.fr;
    }
    case "id": {
      const mod = await import("./dictionaries/id");
      return mod.id;
    }
    case "ja": {
      const mod = await import("./dictionaries/ja");
      return mod.ja;
    }
    case "zh": {
      const mod = await import("./dictionaries/zh");
      return mod.zh;
    }
    default: {
      return en;
    }
  }
}

async function fetchAndCacheLocale(
  code: string
): Promise<TranslationDictionary> {
  try {
    const dict = await importLocale(code);
    DICTIONARIES[code] = dict;
    pendingLoads.delete(code);
    for (const listener of dictionaryListeners) {
      listener();
    }
    return dict;
  } catch {
    pendingLoads.delete(code);
    return en;
  }
}

export function loadLocaleDictionary(
  locale: string
): Promise<TranslationDictionary> {
  const code = normalizeLocale(locale);
  const cached = DICTIONARIES[code];
  if (cached) {
    return Promise.resolve(cached);
  }
  const inflight = pendingLoads.get(code);
  if (inflight) {
    return inflight;
  }
  const promise = fetchAndCacheLocale(code);
  pendingLoads.set(code, promise);
  return promise;
}
