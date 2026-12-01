import { useCallback, useEffect, useRef, useState } from "react";

interface SpeechRecognitionAlternativeLike {
  transcript: string;
}

interface SpeechRecognitionResultLike {
  readonly isFinal: boolean;
  readonly length: number;
  [index: number]: SpeechRecognitionAlternativeLike | undefined;
}

interface SpeechRecognitionEventLike {
  readonly results: Iterable<SpeechRecognitionResultLike | undefined> & {
    readonly length: number;
    [index: number]: SpeechRecognitionResultLike | undefined;
  };
}

interface SpeechRecognitionLike {
  addEventListener: ((
    type: "result",
    listener: (event: SpeechRecognitionEventLike) => void
  ) => void) &
    ((type: "error", listener: () => void) => void);
  continuous: boolean;
  interimResults: boolean;
  lang: string;
  start: () => void;
  stop: () => void;
}

async function closeAudioContextSafely(ctx: AudioContext): Promise<void> {
  try {
    await ctx.close();
  } catch {
    // Ignore close errors
  }
}

type SpeechRecognitionCtor = new () => SpeechRecognitionLike;

function getSpeechRecognitionCtor(): SpeechRecognitionCtor | null {
  if (typeof window === "undefined") {
    return null;
  }
  const win = window as unknown as {
    SpeechRecognition?: SpeechRecognitionCtor;
    webkitSpeechRecognition?: SpeechRecognitionCtor;
  };
  return win.SpeechRecognition ?? win.webkitSpeechRecognition ?? null;
}

function selectBestAudioMimeType(): string {
  if (typeof MediaRecorder === "undefined") {
    return "";
  }
  const candidates = [
    "audio/webm;codecs=opus",
    "audio/webm",
    "audio/mp4",
    "audio/ogg;codecs=opus",
  ];
  for (const mime of candidates) {
    if (
      typeof MediaRecorder.isTypeSupported === "function" &&
      MediaRecorder.isTypeSupported(mime)
    ) {
      return mime;
    }
  }
  return "";
}

const MAX_RECORDING_SECONDS = 120;

export interface UseAudioRecorderOptions {
  enableLiveCaptions?: boolean;
  languageCode?: string;
}

export function useAudioRecorder({
  enableLiveCaptions = false,
  languageCode = "de",
}: UseAudioRecorderOptions = {}) {
  const [isRecording, setIsRecording] = useState(false);
  const [elapsedSeconds, setElapsedSeconds] = useState(0);
  const [audioLevel, setAudioLevel] = useState(0);
  const [audioBlob, setAudioBlob] = useState<Blob | null>(null);
  const [audioUrl, setAudioUrl] = useState<string | null>(null);
  const [liveCaption, setLiveCaption] = useState("");
  const [error, setError] = useState<string | null>(null);

  const mediaRecorderRef = useRef<MediaRecorder | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const chunksRef = useRef<BlobPart[]>([]);
  const timerRef = useRef<ReturnType<typeof setInterval> | null>(null);
  const rafRef = useRef<number | null>(null);
  const audioCtxRef = useRef<AudioContext | null>(null);
  const recognitionRef = useRef<SpeechRecognitionLike | null>(null);
  const startedAtRef = useRef<number>(0);

  const isSupported =
    typeof navigator !== "undefined" &&
    Boolean(navigator.mediaDevices?.getUserMedia) &&
    typeof MediaRecorder !== "undefined";

  const isLiveCaptionsSupported = getSpeechRecognitionCtor() !== null;

  const teardownCapture = useCallback(() => {
    if (timerRef.current) {
      clearInterval(timerRef.current);
      timerRef.current = null;
    }
    if (rafRef.current !== null) {
      cancelAnimationFrame(rafRef.current);
      rafRef.current = null;
    }
    if (recognitionRef.current) {
      try {
        recognitionRef.current.stop();
      } catch {
        // Ignore stop errors
      }
      recognitionRef.current = null;
    }
    if (audioCtxRef.current) {
      closeAudioContextSafely(audioCtxRef.current);
      audioCtxRef.current = null;
    }
    if (streamRef.current) {
      for (const track of streamRef.current.getTracks()) {
        track.stop();
      }
      streamRef.current = null;
    }
    setAudioLevel(0);
  }, []);

  const stopRecording = useCallback(() => {
    const recorder = mediaRecorderRef.current;
    if (recorder && recorder.state !== "inactive") {
      try {
        recorder.stop();
      } catch {
        teardownCapture();
        setIsRecording(false);
      }
    } else {
      teardownCapture();
      setIsRecording(false);
    }
  }, [teardownCapture]);

  const clearRecording = useCallback(() => {
    if (audioUrl) {
      URL.revokeObjectURL(audioUrl);
    }
    setAudioBlob(null);
    setAudioUrl(null);
    setElapsedSeconds(0);
    setLiveCaption("");
    setError(null);
  }, [audioUrl]);

  const startRecording = useCallback(async () => {
    if (!isSupported) {
      setError(
        "Microphone recording is not supported in this browser. You can still type your spoken response below."
      );
      return;
    }

    setError(null);
    if (audioUrl) {
      URL.revokeObjectURL(audioUrl);
      setAudioUrl(null);
    }
    setAudioBlob(null);
    setLiveCaption("");
    setElapsedSeconds(0);

    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      streamRef.current = stream;

      const mimeType = selectBestAudioMimeType();
      const recorder = mimeType
        ? new MediaRecorder(stream, {
            audioBitsPerSecond: 32_000,
            mimeType,
          })
        : new MediaRecorder(stream);

      chunksRef.current = [];
      mediaRecorderRef.current = recorder;

      recorder.ondataavailable = (ev: BlobEvent) => {
        if (ev.data && ev.data.size > 0) {
          chunksRef.current.push(ev.data);
        }
      };

      recorder.onstop = () => {
        const finalType = recorder.mimeType || mimeType || "audio/webm";
        const blob = new Blob(chunksRef.current, { type: finalType });
        const nextUrl = URL.createObjectURL(blob);
        setAudioBlob(blob);
        setAudioUrl(nextUrl);
        setIsRecording(false);
        teardownCapture();
      };

      // Audio level meter via Web Audio AnalyserNode
      if (typeof AudioContext !== "undefined") {
        try {
          const ctx = new AudioContext();
          audioCtxRef.current = ctx;
          const source = ctx.createMediaStreamSource(stream);
          const analyser = ctx.createAnalyser();
          analyser.fftSize = 256;
          source.connect(analyser);
          const buffer = new Uint8Array(analyser.frequencyBinCount);

          const sampleLevel = () => {
            analyser.getByteFrequencyData(buffer);
            let sum = 0;
            for (const val of buffer) {
              sum += val;
            }
            const avg = buffer.length > 0 ? sum / buffer.length : 0;
            setAudioLevel(Math.min(1, avg / 90));
            rafRef.current = requestAnimationFrame(sampleLevel);
          };
          rafRef.current = requestAnimationFrame(sampleLevel);
        } catch {
          // Non-fatal if AudioContext cannot start
        }
      }

      // Optional browser live captions preview
      if (enableLiveCaptions) {
        const SpeechCtor = getSpeechRecognitionCtor();
        if (SpeechCtor) {
          try {
            const recognition = new SpeechCtor();
            recognition.continuous = true;
            recognition.interimResults = true;
            recognition.lang = languageCode;
            recognition.addEventListener("result", (event) => {
              const parts: string[] = [];
              for (const res of event.results) {
                const alt = res?.[0];
                if (alt?.transcript) {
                  parts.push(alt.transcript.trim());
                }
              }
              setLiveCaption(parts.join(" ").trim());
            });
            recognition.addEventListener("error", () => {
              // Optional progressive enhancement
            });
            recognition.start();
            recognitionRef.current = recognition;
          } catch {
            // Optional progressive enhancement
          }
        }
      }

      startedAtRef.current = Date.now();
      recorder.start(250);
      setIsRecording(true);

      timerRef.current = setInterval(() => {
        const secs = Math.floor((Date.now() - startedAtRef.current) / 1000);
        setElapsedSeconds(secs);
        if (secs >= MAX_RECORDING_SECONDS) {
          stopRecording();
        }
      }, 250);
    } catch {
      teardownCapture();
      setIsRecording(false);
      setError(
        "Microphone access was denied or unavailable. Allow mic permission or type your response manually below."
      );
    }
  }, [
    audioUrl,
    enableLiveCaptions,
    isSupported,
    languageCode,
    stopRecording,
    teardownCapture,
  ]);

  useEffect(
    () => () => {
      teardownCapture();
    },
    [teardownCapture]
  );

  useEffect(
    () => () => {
      if (audioUrl) {
        URL.revokeObjectURL(audioUrl);
      }
    },
    [audioUrl]
  );

  return {
    audioBlob,
    audioLevel,
    audioUrl,
    clearRecording,
    elapsedSeconds,
    error,
    isLiveCaptionsSupported,
    isRecording,
    isSupported,
    liveCaption,
    maxRecordingSeconds: MAX_RECORDING_SECONDS,
    startRecording,
    stopRecording,
  };
}
