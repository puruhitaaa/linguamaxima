import { useCallback, useEffect, useMemo, useState } from "react";

import { useLanguagePair } from "../language-context";
import * as dictionaryLoader from "./dictionary-loader";
import type { TranslationKey } from "./types";

export * from "./types";
export { DICTIONARIES, loadLocaleDictionary } from "./dictionary-loader";

function getNestedValue(
  obj: Record<string, unknown>,
  path: string
): string | undefined {
  const parts = path.split(".");
  let current: unknown = obj;
  for (const part of parts) {
    if (
      current === undefined ||
      current === null ||
      typeof current !== "object"
    ) {
      return undefined;
    }
    current = (current as Record<string, unknown>)[part];
  }
  return typeof current === "string" ? current : undefined;
}

export function interpolate(
  template: string,
  params?: Record<string, string | number>
): string {
  if (!params) {
    return template;
  }
  return template.replaceAll(/\{(?<paramKey>\w+)\}/gu, (match, key) =>
    key in params ? String(params[key]) : match
  );
}

export function translate(
  key: TranslationKey,
  params?: Record<string, string | number>,
  locale = "en"
): string {
  const normalized = locale.toLowerCase().trim();
  const dict =
    dictionaryLoader.DICTIONARIES[normalized] ||
    dictionaryLoader.DICTIONARIES.en;
  let text = getNestedValue(dict as unknown as Record<string, unknown>, key);

  // Fallback to English if key missing in dictionary
  if (!text && dict !== dictionaryLoader.DICTIONARIES.en) {
    text = getNestedValue(
      dictionaryLoader.DICTIONARIES.en as unknown as Record<string, unknown>,
      key
    );
  }

  if (!text) {
    return key;
  }

  return interpolate(text, params);
}

export function translateCategory(slug: string, locale = "en"): string {
  const normalized = locale.toLowerCase().trim();
  const dict =
    dictionaryLoader.DICTIONARIES[normalized] ||
    dictionaryLoader.DICTIONARIES.en;
  if (dict.categories && slug in dict.categories) {
    return dict.categories[slug];
  }
  if (
    dictionaryLoader.DICTIONARIES.en.categories &&
    slug in dictionaryLoader.DICTIONARIES.en.categories
  ) {
    return dictionaryLoader.DICTIONARIES.en.categories[slug];
  }
  // Default format slug to Title Case
  return slug
    .split("-")
    .map((w) => w.charAt(0).toUpperCase() + w.slice(1))
    .join(" ");
}

export function useTranslation(explicitLangCode?: string) {
  const { originLanguage } = useLanguagePair();
  const locale = dictionaryLoader.normalizeLocale(
    explicitLangCode || originLanguage.code || "en"
  );
  const [loadedVersion, setLoadedVersion] = useState(0);

  useEffect(() => {
    const listener = () => {
      setLoadedVersion((v) => v + 1);
    };
    dictionaryLoader.dictionaryListeners.add(listener);
    if (!dictionaryLoader.DICTIONARIES[locale]) {
      void dictionaryLoader.loadLocaleDictionary(locale);
    }
    return () => {
      dictionaryLoader.dictionaryListeners.delete(listener);
    };
  }, [locale]);

  const t = useCallback(
    (key: TranslationKey, params?: Record<string, string | number>): string => {
      void loadedVersion;
      return translate(key, params, locale);
    },
    [locale, loadedVersion]
  );

  const tCategory = useCallback(
    (slug: string): string => {
      void loadedVersion;
      return translateCategory(slug, locale);
    },
    [locale, loadedVersion]
  );

  return useMemo(
    () => ({
      currentLocale: locale,
      t,
      tCategory,
    }),
    [locale, t, tCategory]
  );
}
