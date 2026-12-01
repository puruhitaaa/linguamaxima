import { Badge } from "@linguamaxima/ui/components/badge";
import { Button } from "@linguamaxima/ui/components/button";
import { Checkbox } from "@linguamaxima/ui/components/checkbox";
import { Textarea } from "@linguamaxima/ui/components/textarea";
import {
  AlertCircle,
  Loader2,
  Mic,
  RotateCcw,
  Send,
  Sparkles,
  Square,
  Volume2,
} from "lucide-react";
import { useEffect, useRef, useState } from "react";

import { useAudioRecorder } from "../../hooks/use-audio-recorder";
import { useTranslation } from "../../lib/i18n";
import { useTranscribeSpeakingAudio } from "../../lib/queries";
import type { SpeakingTranscribeResult } from "../../types/api";

interface SpeakingRecorderProps {
  isEvaluating: boolean;
  onResetAttempt?: () => void;
  onSubmitForEvaluation: (payload: {
    durationSeconds: number;
    pauseCount: number;
    pronunciationNote?: string | null;
    sttProvider?: string | null;
    transcript: string;
    wordsPerMinute: number;
  }) => void;
  originLanguageCode: string;
  originLanguageName: string;
  promptId: number;
  targetDurationSeconds: number;
  targetLanguageCode: string;
  targetLanguageName: string;
}

interface RecorderCaptureBoxProps {
  audioLevel: number;
  audioUrl: string | null;
  elapsedSeconds: number;
  enableLiveCaptions: boolean;
  includePronunciation: boolean;
  isBusy: boolean;
  isLiveCaptionsSupported: boolean;
  isRecording: boolean;
  isSupported: boolean;
  liveCaption: string;
  maxRecordingSeconds: number;
  onReRecord: () => void;
  onStartRecording: () => void;
  onStopRecording: () => void;
  onToggleLiveCaptions: (checked: boolean) => void;
  onTogglePronunciation: (checked: boolean) => void;
  recorderError: string | null;
  targetDurationSeconds: number;
  transcript: string;
}

function RecorderCaptureBox({
  audioLevel,
  audioUrl,
  elapsedSeconds,
  enableLiveCaptions,
  includePronunciation,
  isBusy,
  isLiveCaptionsSupported,
  isRecording,
  isSupported,
  liveCaption,
  maxRecordingSeconds,
  onReRecord,
  onStartRecording,
  onStopRecording,
  onToggleLiveCaptions,
  onTogglePronunciation,
  recorderError,
  targetDurationSeconds,
  transcript,
}: RecorderCaptureBoxProps) {
  const { t } = useTranslation();

  return (
    <div className="flex flex-col items-center justify-center rounded-2xl border border-border bg-background/80 p-6 space-y-4 text-center">
      <div className="flex flex-wrap items-center justify-center gap-4 text-xs text-muted-foreground">
        {isLiveCaptionsSupported && (
          <label className="inline-flex items-center gap-2 cursor-pointer select-none">
            <Checkbox
              checked={enableLiveCaptions}
              onCheckedChange={(checked) =>
                onToggleLiveCaptions(Boolean(checked))
              }
              disabled={isRecording}
            />
            <span>{t("speaking.liveCaptionsToggle")}</span>
          </label>
        )}
        <label className="inline-flex items-center gap-2 cursor-pointer select-none">
          <Checkbox
            checked={includePronunciation}
            onCheckedChange={(checked) =>
              onTogglePronunciation(Boolean(checked))
            }
            disabled={isRecording}
          />
          <span>{t("speaking.pronunciationModeToggle")}</span>
        </label>
      </div>

      {/* Live Meter Bars */}
      <div
        className="flex items-center justify-center gap-1.5 h-10"
        aria-hidden="true"
      >
        {METER_BARS.map((bar) => {
          const heightPct = isRecording
            ? Math.max(20, Math.round(audioLevel * bar.weight * 100))
            : 20;
          return (
            <span
              key={bar.id}
              style={{ height: `${heightPct}%` }}
              className={`w-1.5 rounded-full transition-all duration-100 ${
                isRecording ? "bg-sky-500" : "bg-muted-foreground/30"
              }`}
            />
          );
        })}
      </div>

      {/* Timer & Target */}
      <div className="space-y-1">
        <div className="text-2xl font-black font-mono text-foreground tracking-tight">
          {formatDuration(elapsedSeconds)}
          <span className="text-xs font-medium text-muted-foreground ml-1.5">
            / {formatDuration(targetDurationSeconds)} target (max{" "}
            {formatDuration(maxRecordingSeconds)})
          </span>
        </div>
        {isRecording && enableLiveCaptions && liveCaption && (
          <p className="text-xs text-sky-600 dark:text-sky-300 bg-sky-500/10 border border-sky-500/20 rounded-xl px-3 py-2 max-w-md mx-auto italic">
            {liveCaption}
          </p>
        )}
      </div>

      {/* Record / Stop / Re-record Buttons */}
      <div className="flex flex-wrap items-center justify-center gap-3">
        {!isRecording ? (
          <Button
            type="button"
            size="lg"
            onClick={onStartRecording}
            disabled={!isSupported || isBusy}
            className="gap-2 bg-sky-500 hover:bg-sky-600 text-white font-semibold rounded-xl px-6 shadow-md shadow-sky-500/20 cursor-pointer"
          >
            <Mic className="size-4" />
            <span>{t("speaking.micStart")}</span>
          </Button>
        ) : (
          <Button
            type="button"
            size="lg"
            onClick={onStopRecording}
            className="gap-2 bg-rose-500 hover:bg-rose-600 text-white font-semibold rounded-xl px-6 shadow-md shadow-rose-500/20 cursor-pointer"
          >
            <Square className="size-4 fill-white" />
            <span>{t("speaking.micStop")}</span>
          </Button>
        )}

        {(audioUrl || transcript) && !isRecording && (
          <Button
            type="button"
            variant="outline"
            size="lg"
            onClick={onReRecord}
            disabled={isBusy}
            className="gap-2 rounded-xl cursor-pointer"
          >
            <RotateCcw className="size-4" />
            <span>{t("speaking.recordAgain")}</span>
          </Button>
        )}
      </div>

      {recorderError && (
        <div className="flex items-center gap-2 text-xs text-amber-600 dark:text-amber-300 bg-amber-500/10 border border-amber-500/25 rounded-xl px-3.5 py-2.5 max-w-lg">
          <AlertCircle className="size-4 shrink-0" />
          <span>{recorderError}</span>
        </div>
      )}
    </div>
  );
}

const METER_BARS = [
  { id: "b1", weight: 0.25 },
  { id: "b2", weight: 0.45 },
  { id: "b3", weight: 0.7 },
  { id: "b4", weight: 0.95 },
  { id: "b5", weight: 0.7 },
  { id: "b6", weight: 0.45 },
  { id: "b7", weight: 0.25 },
];

function getAudioExtension(mimeType: string): string {
  if (mimeType.includes("mp4")) {
    return "mp4";
  }
  if (mimeType.includes("ogg")) {
    return "ogg";
  }
  return "webm";
}

function AudioPlaybackSection({
  audioUrl,
  sttResult,
}: {
  audioUrl: string;
  sttResult: SpeakingTranscribeResult | null;
}) {
  return (
    <div className="rounded-xl border border-border bg-background/60 p-3.5 space-y-2.5">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <span className="text-xs font-semibold text-muted-foreground flex items-center gap-1.5">
          <Volume2 className="size-3.5 text-sky-600 dark:text-sky-400" />
          <span>Your Recording Playback</span>
        </span>
        {sttResult && (
          <div className="flex flex-wrap items-center gap-1.5">
            <Badge variant="outline" className="text-[11px]">
              {sttResult.word_count} words
            </Badge>
            <Badge variant="outline" className="text-[11px]">
              {sttResult.words_per_minute} WPM
            </Badge>
            <Badge variant="outline" className="text-[11px]">
              STT: {sttResult.stt_provider}
            </Badge>
          </div>
        )}
      </div>
      {/* Ephemeral local blob playback only */}
      <audio controls src={audioUrl} className="w-full h-9">
        <track kind="captions" />
      </audio>
      {sttResult?.pronunciation_note && (
        <div className="rounded-xl border border-indigo-500/25 bg-indigo-500/10 p-3 text-xs text-indigo-700 dark:text-indigo-200 flex items-start gap-2">
          <Sparkles className="size-4 shrink-0 mt-0.5 text-indigo-500" />
          <div>
            <span className="font-bold block mb-0.5">
              Pronunciation & Rhythm Note:
            </span>
            <span>{sttResult.pronunciation_note}</span>
          </div>
        </div>
      )}
    </div>
  );
}

function formatDuration(totalSeconds: number): string {
  const mins = Math.floor(totalSeconds / 60);
  const secs = Math.floor(totalSeconds % 60);
  return `${mins}:${String(secs).padStart(2, "0")}`;
}

export function SpeakingRecorder({
  isEvaluating,
  onResetAttempt,
  onSubmitForEvaluation,
  originLanguageCode,
  originLanguageName,
  promptId,
  targetDurationSeconds,
  targetLanguageCode,
  targetLanguageName,
}: SpeakingRecorderProps) {
  const { t } = useTranslation();
  const [enableLiveCaptions, setEnableLiveCaptions] = useState(false);
  const [includePronunciation, setIncludePronunciation] = useState(false);
  const [transcript, setTranscript] = useState("");
  const [sttResult, setSttResult] = useState<SpeakingTranscribeResult | null>(
    null
  );
  const lastTranscribedBlobRef = useRef<Blob | null>(null);

  const transcribeMutation = useTranscribeSpeakingAudio();
  const { mutate: transcribeAudio } = transcribeMutation;

  const {
    audioBlob,
    audioLevel,
    audioUrl,
    clearRecording,
    elapsedSeconds,
    error: recorderError,
    isLiveCaptionsSupported,
    isRecording,
    isSupported,
    liveCaption,
    maxRecordingSeconds,
    startRecording,
    stopRecording,
  } = useAudioRecorder({
    enableLiveCaptions,
    languageCode: targetLanguageCode,
  });

  // Automatically transcribe newly finished audio recording via Groq Whisper
  useEffect(() => {
    if (!audioBlob || audioBlob === lastTranscribedBlobRef.current) {
      return;
    }
    lastTranscribedBlobRef.current = audioBlob;

    const ext = getAudioExtension(audioBlob.type);

    const formData = new FormData();
    formData.append("audio", audioBlob, `speaking.${ext}`);
    formData.append("language_code", targetLanguageCode);
    formData.append("origin_language_code", originLanguageCode);
    formData.append("target_language_name", targetLanguageName);
    formData.append("origin_language_name", originLanguageName);
    formData.append("prompt_id", String(promptId));
    formData.append(
      "duration_seconds",
      String(Math.max(1, elapsedSeconds || 5))
    );
    formData.append("include_pronunciation", String(includePronunciation));

    transcribeAudio(formData, {
      onSuccess: (res) => {
        setSttResult(res);
        setTranscript(res.transcript);
      },
    });
  }, [
    audioBlob,
    elapsedSeconds,
    includePronunciation,
    originLanguageCode,
    originLanguageName,
    promptId,
    targetLanguageCode,
    targetLanguageName,
    transcribeAudio,
  ]);

  const handleReRecord = () => {
    clearRecording();
    setTranscript("");
    setSttResult(null);
    lastTranscribedBlobRef.current = null;
    onResetAttempt?.();
  };

  const handleSubmit = () => {
    const cleaned = transcript.trim();
    if (!cleaned) {
      return;
    }
    const effectiveDuration =
      sttResult?.duration_seconds ?? Math.max(5, elapsedSeconds || 15);
    const words = cleaned.split(/\s+/u).filter(Boolean).length;
    const effectiveWpm =
      sttResult?.words_per_minute ??
      Math.round((words / Math.max(1, effectiveDuration / 60)) * 10) / 10;

    onSubmitForEvaluation({
      durationSeconds: effectiveDuration,
      pauseCount: sttResult?.pause_count ?? 0,
      pronunciationNote: sttResult?.pronunciation_note ?? null,
      sttProvider: sttResult?.stt_provider ?? "manual",
      transcript: cleaned,
      wordsPerMinute: effectiveWpm,
    });
  };

  return (
    <div className="rounded-2xl border border-border bg-card/80 p-5 space-y-5">
      {/* Mic Capture & Live Controls */}
      <RecorderCaptureBox
        audioLevel={audioLevel}
        audioUrl={audioUrl}
        elapsedSeconds={elapsedSeconds}
        enableLiveCaptions={enableLiveCaptions}
        includePronunciation={includePronunciation}
        isBusy={transcribeMutation.isPending || isEvaluating}
        isLiveCaptionsSupported={isLiveCaptionsSupported}
        isRecording={isRecording}
        isSupported={isSupported}
        liveCaption={liveCaption}
        maxRecordingSeconds={maxRecordingSeconds}
        onReRecord={handleReRecord}
        onStartRecording={startRecording}
        onStopRecording={stopRecording}
        onToggleLiveCaptions={setEnableLiveCaptions}
        onTogglePronunciation={setIncludePronunciation}
        recorderError={recorderError}
        targetDurationSeconds={targetDurationSeconds}
        transcript={transcript}
      />

      {/* Transcribing Spinner */}
      {transcribeMutation.isPending && (
        <div className="flex items-center justify-center gap-2.5 rounded-xl border border-sky-500/30 bg-sky-500/10 px-4 py-3 text-xs font-semibold text-sky-600 dark:text-sky-300">
          <Loader2 className="size-4 animate-spin" />
          <span>Transcribing speech with Groq Whisper...</span>
        </div>
      )}

      {/* Local Audio Self-Playback + Telemetry Chips */}
      {audioUrl && !isRecording && (
        <AudioPlaybackSection audioUrl={audioUrl} sttResult={sttResult} />
      )}

      {/* Transcript Review & Score Submission */}
      <div className="space-y-2.5">
        <label
          htmlFor={`speaking-transcript-${promptId}`}
          className="text-xs font-bold text-foreground block"
        >
          {t("speaking.transcriptLabel")}
        </label>
        <Textarea
          id={`speaking-transcript-${promptId}`}
          value={transcript}
          onChange={(e) => setTranscript(e.target.value)}
          placeholder="Record your voice above, or type/adjust your spoken response here before scoring..."
          rows={4}
          disabled={isRecording || transcribeMutation.isPending || isEvaluating}
          className="rounded-xl bg-background border-border text-sm leading-relaxed"
        />

        <div className="flex justify-end pt-1">
          <Button
            type="button"
            onClick={handleSubmit}
            disabled={
              transcript.trim().length < 2 ||
              isRecording ||
              transcribeMutation.isPending ||
              isEvaluating
            }
            className="gap-2 bg-emerald-500 hover:bg-emerald-600 text-white font-semibold rounded-xl px-5 cursor-pointer"
          >
            {isEvaluating ? (
              <>
                <Loader2 className="size-4 animate-spin" />
                <span>Scoring Speaking...</span>
              </>
            ) : (
              <>
                <Send className="size-4" />
                <span>{t("speaking.scoreSpeakingBtn")}</span>
              </>
            )}
          </Button>
        </div>
      </div>
    </div>
  );
}
