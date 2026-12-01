import { toast } from "sonner";

import { api } from "./api";
import type { TranslationKey } from "./i18n/types";

export interface PlayPronunciationOptions {
  languageCode?: string;
  onError?: (error: unknown) => void;
  onEnd?: () => void;
  onStart?: () => void;
  t?: (key: TranslationKey, params?: Record<string, string | number>) => string;
  url?: string | null;
  word?: string;
}

const MAX_TTS_CACHE_SIZE = 200;
const ttsUrlCache = new Map<string, string>();
let activeAudioElement: HTMLAudioElement | null = null;
let playbackGeneration = 0;

function setBoundedTtsCache(key: string, value: string): void {
  if (ttsUrlCache.has(key)) {
    ttsUrlCache.delete(key);
  } else if (ttsUrlCache.size >= MAX_TTS_CACHE_SIZE) {
    const oldestKey = ttsUrlCache.keys().next().value;
    if (oldestKey !== undefined) {
      ttsUrlCache.delete(oldestKey);
    }
  }
  ttsUrlCache.set(key, value);
}

async function resolveAudioMediaUrl(
  url: string | null | undefined,
  word: string | undefined,
  languageCode: string
): Promise<string> {
  let mediaUrl = api.getMediaUrl(url ?? undefined);
  const cacheKey = word ? `${languageCode}:${word}` : "";

  if (!mediaUrl && cacheKey) {
    mediaUrl = ttsUrlCache.get(cacheKey) ?? "";
  }

  if (!mediaUrl && word) {
    try {
      const res = await api.generateTTS(word, languageCode);
      if (res.audio_url) {
        mediaUrl = api.getMediaUrl(res.audio_url);
        if (mediaUrl && cacheKey) {
          setBoundedTtsCache(cacheKey, mediaUrl);
        }
      }
    } catch {
      // Backend TTS failed, fallback will be tried below
    }
  }

  return mediaUrl;
}

function showAudioErrorToast(safeT: (key: TranslationKey) => string): void {
  toast.error(safeT("audio.errorTitle"), {
    description: safeT("audio.errorDesc"),
    duration: 8000,
    id: "audio-vpn-error",
  });
}

function stopActiveAudio(): void {
  if (!activeAudioElement) {
    return;
  }
  try {
    activeAudioElement.pause();
    activeAudioElement.currentTime = 0;
  } catch {
    // Ignore pause errors
  }
  activeAudioElement = null;
}

export async function playPronunciationAudio(
  options: PlayPronunciationOptions
): Promise<() => void> {
  const {
    url,
    word,
    languageCode = "de",
    onStart,
    onEnd,
    onError,
    t,
  } = options || {};

  const safeT: (key: TranslationKey) => string =
    typeof t === "function" ? t : String;

  playbackGeneration += 1;
  const currentGen = playbackGeneration;
  let hasStarted = false;
  let isCancelled = false;
  const isStale = () => isCancelled || currentGen !== playbackGeneration;

  stopActiveAudio();

  // 5-second timeout to warn user about VPN / Cloudflare WARP / DNS changes
  const timeoutId = setTimeout(() => {
    if (!hasStarted && !isStale()) {
      toast.warning(safeT("audio.timeoutWarningTitle"), {
        description: safeT("audio.timeoutWarningDesc"),
        duration: 8000,
        id: "audio-vpn-timeout-warning",
      });
    }
  }, 5000);

  const cleanup = () => {
    isCancelled = true;
    clearTimeout(timeoutId);
    if (currentGen === playbackGeneration) {
      stopActiveAudio();
      if (typeof window !== "undefined" && "speechSynthesis" in window) {
        try {
          window.speechSynthesis.cancel();
        } catch {
          // Ignore
        }
      }
    }
  };

  const notifyStart = () => {
    if (!hasStarted && !isStale()) {
      hasStarted = true;
      clearTimeout(timeoutId);
      onStart?.();
    }
  };

  const notifyEnd = () => {
    clearTimeout(timeoutId);
    if (currentGen === playbackGeneration && activeAudioElement) {
      activeAudioElement = null;
    }
    onEnd?.();
  };

  const trySpeechSynthesisFallback = (): boolean => {
    if (
      !word ||
      typeof window === "undefined" ||
      !("speechSynthesis" in window)
    ) {
      return false;
    }
    try {
      window.speechSynthesis.cancel();
      const utterance = new SpeechSynthesisUtterance(word);
      if (languageCode) {
        utterance.lang = languageCode;
      }
      utterance.addEventListener("start", notifyStart, { once: true });
      utterance.addEventListener("end", notifyEnd, { once: true });
      utterance.addEventListener(
        "error",
        (e) => {
          onError?.(e);
          notifyEnd();
        },
        { once: true }
      );
      window.speechSynthesis.speak(utterance);
      return true;
    } catch {
      return false;
    }
  };

  const handleFallbackOrToast = (err: unknown) => {
    if (!trySpeechSynthesisFallback()) {
      showAudioErrorToast(safeT);
      onError?.(err);
      notifyEnd();
    }
  };

  const mediaUrl = await resolveAudioMediaUrl(url, word, languageCode);

  if (isStale()) {
    clearTimeout(timeoutId);
    return cleanup;
  }

  if (mediaUrl) {
    try {
      const audio = new Audio(mediaUrl);
      activeAudioElement = audio;
      audio.addEventListener("playing", notifyStart, { once: true });
      audio.addEventListener("ended", notifyEnd, { once: true });
      audio.addEventListener(
        "error",
        () => handleFallbackOrToast(new Error("Audio playback failed")),
        { once: true }
      );
      await audio.play();
      notifyStart();
      return cleanup;
    } catch (error) {
      handleFallbackOrToast(error);
      return cleanup;
    }
  }

  clearTimeout(timeoutId);
  handleFallbackOrToast(new Error("No audio source available"));
  return cleanup;
}
