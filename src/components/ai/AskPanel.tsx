import { useCallback, useEffect, useId, useRef, useState, useSyncExternalStore, type SubmitEvent } from "react";
import { Mic, RotateCcw, Square } from "lucide-react";
import { audioFilenameForMimeType, formatRecordingTime, selectRecorderMimeType } from "@/lib/ai/client";
import { AI_AUDIO_MAX_SECONDS, AI_QUESTION_MAX_LENGTH } from "@/lib/ai/config";
import {
  AI_ANSWER_FAILED_MESSAGE,
  AI_CONTEXT_LIMITED_NOTICE,
  AI_MIC_DENIED_MESSAGE,
  AI_MIC_UNSUPPORTED_MESSAGE,
  AI_QUESTION_INVALID_MESSAGE,
  AI_RECORDING_LIMIT_MESSAGE,
  AI_TRANSCRIBE_FAILED_MESSAGE,
} from "@/lib/ai/messages";
import type { AiAskResult, AiSource } from "@/lib/ai/types";
import { parseAskResponse, readApiError, validateAudioUpload } from "@/lib/ai/validation";
import { formatServiceDate } from "@/lib/records";

type PanelPhase = "idle" | "recording" | "transcribing" | "asking";

function isBusyPhase(phase: PanelPhase): boolean {
  return phase !== "idle";
}

interface RecorderEnvironment {
  recorder: typeof MediaRecorder;
  mediaDevices: MediaDevices;
}

function readRecorderEnvironment(): RecorderEnvironment | null {
  const scope = globalThis as {
    MediaRecorder?: typeof MediaRecorder;
    navigator?: { mediaDevices?: MediaDevices };
  };
  const recorder = scope.MediaRecorder;
  const mediaDevices = scope.navigator?.mediaDevices;

  if (typeof recorder === "undefined" || typeof mediaDevices === "undefined") {
    return null;
  }

  return { recorder, mediaDevices };
}

function getRecorderSupport(): boolean {
  const environment = readRecorderEnvironment();

  if (!environment) {
    return false;
  }

  return selectRecorderMimeType((mime) => environment.recorder.isTypeSupported(mime)) !== null;
}

function getServerRecorderSupport(): boolean {
  return true;
}

function subscribeRecorderSupport(): () => void {
  return () => undefined;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function readTranscribeText(payload: unknown): string | null {
  if (!isRecord(payload)) {
    return null;
  }

  const value = payload.text;

  if (typeof value !== "string") {
    return null;
  }

  const text = value.trim();

  return text.length > 0 && text.length <= AI_QUESTION_MAX_LENGTH ? text : null;
}

function SourceCard({ source }: { source: AiSource }) {
  if (source.type === "service") {
    return (
      <li className="rounded-lg border border-white/10 bg-white/5 p-3 text-sm">
        <span className="inline-block rounded bg-purple-500/20 px-2 py-0.5 text-xs font-medium text-purple-200">
          Usługa
        </span>
        <p className="mt-2 font-mono text-xs text-blue-100/60">{formatServiceDate(source.serviceDate)}</p>
        <p className="mt-1 whitespace-pre-line text-white">{source.description}</p>
        <p className="mt-1 text-blue-100/70">{source.vehicleLabel}</p>
        <a href={source.href} className="mt-2 inline-block text-purple-300 hover:underline">
          Zobacz historię auta
        </a>
      </li>
    );
  }

  if (source.type === "vehicle") {
    return (
      <li className="rounded-lg border border-white/10 bg-white/5 p-3 text-sm">
        <span className="inline-block rounded bg-blue-500/20 px-2 py-0.5 text-xs font-medium text-blue-200">Auto</span>
        <p className="mt-2 text-white">{`${source.make} ${source.model}`}</p>
        <p className="mt-1 font-mono text-xs text-blue-100/60">{source.registrationNumber}</p>
        <p className="mt-1 text-blue-100/70">{source.ownerName}</p>
        <a href={source.href} className="mt-2 inline-block text-purple-300 hover:underline">
          Zobacz auto
        </a>
      </li>
    );
  }

  return (
    <li className="rounded-lg border border-white/10 bg-white/5 p-3 text-sm">
      <span className="inline-block rounded bg-emerald-500/20 px-2 py-0.5 text-xs font-medium text-emerald-200">
        Klient
      </span>
      <p className="mt-2 text-white">{source.fullName}</p>
      <p className="mt-1 font-mono text-xs text-blue-100/60">{source.phone}</p>
      <a href={source.href} className="mt-2 inline-block text-purple-300 hover:underline">
        Zobacz klienta
      </a>
    </li>
  );
}

export function AskPanel() {
  const [question, setQuestion] = useState("");
  const [phase, setPhase] = useState<PanelPhase>("idle");
  const [answer, setAnswer] = useState<AiAskResult | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [retryQuestion, setRetryQuestion] = useState<string | null>(null);
  const [statusMessage, setStatusMessage] = useState<string | null>(null);
  const [elapsedSeconds, setElapsedSeconds] = useState(0);
  const recorderSupported = useSyncExternalStore(
    subscribeRecorderSupport,
    getRecorderSupport,
    getServerRecorderSupport,
  );
  const phaseRef = useRef<PanelPhase>("idle");
  const mountedRef = useRef(true);
  const requestingRef = useRef(false);
  const stoppingRef = useRef(false);
  const mediaRecorderRef = useRef<MediaRecorder | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const chunksRef = useRef<Blob[]>([]);
  const elapsedRef = useRef(0);
  const askAbortRef = useRef<AbortController | null>(null);
  const transcribeAbortRef = useRef<AbortController | null>(null);
  const textareaRef = useRef<HTMLTextAreaElement>(null);
  const questionId = useId();
  const counterId = useId();

  const updatePhase = useCallback((next: PanelPhase) => {
    phaseRef.current = next;
    setPhase(next);
  }, []);

  const releaseStream = useCallback(() => {
    const stream = streamRef.current;

    if (stream) {
      for (const track of stream.getTracks()) {
        track.stop();
      }

      streamRef.current = null;
    }
  }, []);

  const stopRecording = useCallback(
    (showLimitMessage: boolean) => {
      if (stoppingRef.current) {
        return;
      }

      stoppingRef.current = true;

      if (showLimitMessage) {
        setStatusMessage(AI_RECORDING_LIMIT_MESSAGE);
      }

      const recorder = mediaRecorderRef.current;

      if (!recorder || recorder.state === "inactive") {
        stoppingRef.current = false;
        releaseStream();
        updatePhase("idle");
        return;
      }

      updatePhase("transcribing");

      try {
        recorder.stop();
      } catch {
        stoppingRef.current = false;
        mediaRecorderRef.current = null;
        releaseStream();
        setError(AI_TRANSCRIBE_FAILED_MESSAGE);
        updatePhase("idle");
      }
    },
    [releaseStream, updatePhase],
  );

  useEffect(() => {
    mountedRef.current = true;

    return () => {
      mountedRef.current = false;
      requestingRef.current = false;
      stoppingRef.current = false;
      askAbortRef.current?.abort();
      transcribeAbortRef.current?.abort();

      const recorder = mediaRecorderRef.current;

      if (recorder) {
        recorder.ondataavailable = null;
        recorder.onstop = null;
        recorder.onerror = null;

        if (recorder.state !== "inactive") {
          recorder.stop();
        }

        mediaRecorderRef.current = null;
      }

      const stream = streamRef.current;

      if (stream) {
        for (const track of stream.getTracks()) {
          track.stop();
        }

        streamRef.current = null;
      }

      chunksRef.current = [];
    };
  }, []);

  useEffect(() => {
    if (phase !== "recording") {
      return;
    }

    const intervalId = window.setInterval(() => {
      elapsedRef.current += 1;
      setElapsedSeconds(elapsedRef.current);

      if (elapsedRef.current >= AI_AUDIO_MAX_SECONDS) {
        stopRecording(true);
      }
    }, 1000);

    return () => {
      window.clearInterval(intervalId);
    };
  }, [phase, stopRecording]);

  async function transcribeRecording(blob: Blob) {
    const validation = validateAudioUpload({ size: blob.size, type: blob.type });

    if (!validation.ok) {
      setError(validation.message);
      updatePhase("idle");
      return;
    }

    const controller = new AbortController();
    transcribeAbortRef.current = controller;

    try {
      const formData = new FormData();
      formData.append("audio", blob, audioFilenameForMimeType(blob.type));
      const response = await fetch("/api/ai/transcribe", {
        method: "POST",
        body: formData,
        headers: { Accept: "application/json" },
        signal: controller.signal,
      });

      if (response.redirected) {
        updatePhase("idle");
        window.location.assign("/auth/signin");
        return;
      }

      const isJson = response.headers.get("content-type")?.includes("application/json") ?? false;
      const payload: unknown = isJson ? await response.json().catch(() => null) : null;

      if (controller.signal.aborted) {
        return;
      }

      if (!response.ok) {
        setError(readApiError(payload) ?? AI_TRANSCRIBE_FAILED_MESSAGE);
        updatePhase("idle");
        return;
      }

      if (!isJson) {
        setError(AI_TRANSCRIBE_FAILED_MESSAGE);
        updatePhase("idle");
        return;
      }

      const text = readTranscribeText(payload);

      if (text === null) {
        setError(AI_TRANSCRIBE_FAILED_MESSAGE);
        updatePhase("idle");
        return;
      }

      setQuestion(text);
      setError(null);
      setStatusMessage(null);
      setRetryQuestion(null);
      updatePhase("idle");
      textareaRef.current?.focus();
    } catch {
      if (controller.signal.aborted) {
        return;
      }

      setError(AI_TRANSCRIBE_FAILED_MESSAGE);
      updatePhase("idle");
    } finally {
      if (transcribeAbortRef.current === controller) {
        transcribeAbortRef.current = null;
      }
    }
  }

  async function startRecording() {
    if (isBusyPhase(phaseRef.current) || requestingRef.current) {
      return;
    }

    const environment = readRecorderEnvironment();

    if (!environment) {
      setError(AI_MIC_UNSUPPORTED_MESSAGE);
      return;
    }

    const mimeType = selectRecorderMimeType((mime) => environment.recorder.isTypeSupported(mime));

    if (mimeType === null) {
      setError(AI_MIC_UNSUPPORTED_MESSAGE);
      return;
    }

    setError(null);
    setStatusMessage(null);
    setRetryQuestion(null);
    requestingRef.current = true;

    let stream: MediaStream;

    try {
      stream = await environment.mediaDevices.getUserMedia({ audio: true });
    } catch (recordError) {
      requestingRef.current = false;

      if (!mountedRef.current) {
        return;
      }

      const name = recordError instanceof Error ? recordError.name : "";
      setError(
        name === "NotAllowedError" || name === "NotFoundError" || name === "SecurityError"
          ? AI_MIC_DENIED_MESSAGE
          : AI_TRANSCRIBE_FAILED_MESSAGE,
      );
      updatePhase("idle");
      return;
    }

    requestingRef.current = false;

    if (!mountedRef.current || isBusyPhase(phaseRef.current)) {
      for (const track of stream.getTracks()) {
        track.stop();
      }
      return;
    }

    streamRef.current = stream;
    chunksRef.current = [];
    stoppingRef.current = false;

    let recorder: MediaRecorder;

    try {
      recorder = new environment.recorder(stream, { mimeType });
    } catch {
      releaseStream();
      setError(AI_TRANSCRIBE_FAILED_MESSAGE);
      updatePhase("idle");
      return;
    }

    recorder.ondataavailable = (event) => {
      if (event.data.size > 0) {
        chunksRef.current.push(event.data);
      }
    };

    recorder.onstop = () => {
      const finalMime = recorder.mimeType.length > 0 ? recorder.mimeType : mimeType;
      const blob = new Blob(chunksRef.current, { type: finalMime });
      chunksRef.current = [];
      mediaRecorderRef.current = null;
      stoppingRef.current = false;
      releaseStream();
      void transcribeRecording(blob);
    };

    recorder.onerror = () => {
      recorder.ondataavailable = null;
      recorder.onstop = null;
      recorder.onerror = null;
      chunksRef.current = [];
      mediaRecorderRef.current = null;
      stoppingRef.current = false;
      releaseStream();
      setError(AI_TRANSCRIBE_FAILED_MESSAGE);
      updatePhase("idle");
    };

    mediaRecorderRef.current = recorder;
    elapsedRef.current = 0;
    setElapsedSeconds(0);
    updatePhase("recording");

    try {
      recorder.start();
    } catch {
      recorder.ondataavailable = null;
      recorder.onstop = null;
      recorder.onerror = null;
      mediaRecorderRef.current = null;
      chunksRef.current = [];
      releaseStream();
      setError(AI_TRANSCRIBE_FAILED_MESSAGE);
      updatePhase("idle");
    }
  }

  async function askQuestion(rawQuestion: string) {
    const questionValue = rawQuestion.trim();

    if (questionValue.length === 0 || questionValue.length > AI_QUESTION_MAX_LENGTH) {
      setError(AI_QUESTION_INVALID_MESSAGE);
      setRetryQuestion(null);
      setAnswer(null);
      return;
    }

    if (isBusyPhase(phaseRef.current) || requestingRef.current) {
      return;
    }

    setError(null);
    setStatusMessage(null);
    setRetryQuestion(null);
    setAnswer(null);
    updatePhase("asking");

    const controller = new AbortController();
    askAbortRef.current = controller;

    try {
      const response = await fetch("/api/ai/ask", {
        method: "POST",
        headers: { "Content-Type": "application/json", Accept: "application/json" },
        body: JSON.stringify({ question: questionValue }),
        signal: controller.signal,
      });

      if (response.redirected) {
        updatePhase("idle");
        window.location.assign("/auth/signin");
        return;
      }

      const isJson = response.headers.get("content-type")?.includes("application/json") ?? false;
      const payload: unknown = isJson ? await response.json().catch(() => null) : null;

      if (controller.signal.aborted) {
        return;
      }

      if (!response.ok) {
        setError(readApiError(payload) ?? AI_ANSWER_FAILED_MESSAGE);
        setRetryQuestion(questionValue);
        updatePhase("idle");
        return;
      }

      if (!isJson) {
        setError(AI_ANSWER_FAILED_MESSAGE);
        setRetryQuestion(questionValue);
        updatePhase("idle");
        return;
      }

      const parsed = parseAskResponse(payload);

      if (parsed === null) {
        setError(AI_ANSWER_FAILED_MESSAGE);
        setRetryQuestion(questionValue);
        updatePhase("idle");
        return;
      }

      setAnswer(parsed);
      updatePhase("idle");
    } catch {
      if (controller.signal.aborted) {
        return;
      }

      setError(AI_ANSWER_FAILED_MESSAGE);
      setRetryQuestion(questionValue);
      updatePhase("idle");
    } finally {
      if (askAbortRef.current === controller) {
        askAbortRef.current = null;
      }
    }
  }

  function handleSubmit(event: SubmitEvent<HTMLFormElement>) {
    event.preventDefault();
    void askQuestion(question);
  }

  function handleRetry() {
    if (retryQuestion !== null) {
      void askQuestion(retryQuestion);
    }
  }

  const isBusy = phase !== "idle";
  const trimmedQuestion = question.trim();
  const canSubmit = !isBusy && trimmedQuestion.length > 0 && trimmedQuestion.length <= AI_QUESTION_MAX_LENGTH;

  return (
    <div data-ask-panel className="space-y-4">
      <form onSubmit={handleSubmit} className="space-y-4">
        <div>
          <div className="mb-1 flex items-center justify-between gap-2">
            <label htmlFor={questionId} className="block text-sm text-blue-100/80">
              Pytanie
            </label>
            <span id={counterId} className="text-xs text-blue-100/60">
              {question.length}/{AI_QUESTION_MAX_LENGTH}
            </span>
          </div>
          <textarea
            ref={textareaRef}
            id={questionId}
            name="question"
            value={question}
            maxLength={AI_QUESTION_MAX_LENGTH}
            rows={3}
            placeholder="Np. Kiedy ostatnio wymieniano olej w Toyocie Corolla?"
            aria-describedby={counterId}
            disabled={isBusy}
            onChange={(event) => {
              setQuestion(event.target.value);
            }}
            className="w-full resize-y rounded-lg border border-white/20 bg-white/10 px-3 py-2 text-white placeholder-white/40 transition-colors focus:ring-2 focus:ring-purple-400 focus:outline-none disabled:opacity-60"
          />
        </div>
        <div className="flex flex-wrap items-center gap-3">
          <button
            type="submit"
            disabled={!canSubmit}
            aria-busy={phase === "asking"}
            className="inline-flex items-center justify-center gap-2 rounded-lg bg-purple-600 px-4 py-2 text-sm font-medium text-white transition-colors hover:bg-purple-500 disabled:pointer-events-none disabled:opacity-50"
          >
            {phase === "asking" ? "Szukam…" : "Zapytaj"}
          </button>
          <button
            type="button"
            onClick={() => {
              if (phase === "recording") {
                stopRecording(false);
                return;
              }

              void startRecording();
            }}
            disabled={!recorderSupported || phase === "transcribing" || phase === "asking"}
            aria-pressed={phase === "recording"}
            className="inline-flex items-center justify-center gap-2 rounded-lg border border-white/20 bg-white/10 px-4 py-2 text-sm font-medium text-white transition-colors hover:bg-white/20 disabled:pointer-events-none disabled:opacity-50"
          >
            {phase === "recording" ? (
              <Square className="size-4" aria-hidden="true" />
            ) : (
              <Mic className="size-4" aria-hidden="true" />
            )}
            {phase === "recording" ? "Zatrzymaj nagrywanie" : "Nagraj głosem"}
          </button>
          {phase === "recording" && (
            <span className="font-mono text-sm text-blue-100/70" aria-live="off">
              {formatRecordingTime(elapsedSeconds)}
            </span>
          )}
        </div>
        {!recorderSupported && <p className="text-sm text-blue-100/60">{AI_MIC_UNSUPPORTED_MESSAGE}</p>}
        {phase === "transcribing" && (
          <p role="status" className="text-sm text-blue-100/70">
            Rozpoznaję mowę…
          </p>
        )}
        {statusMessage && (
          <p
            role="status"
            className="rounded-lg border border-amber-500/30 bg-amber-900/30 px-3 py-2 text-sm text-amber-200"
          >
            {statusMessage}
          </p>
        )}
        {error && (
          <p role="alert" className="rounded-lg border border-red-500/30 bg-red-900/30 px-3 py-2 text-sm text-red-300">
            {error}
          </p>
        )}
        {retryQuestion !== null && phase === "idle" && (
          <button
            type="button"
            onClick={handleRetry}
            className="inline-flex items-center justify-center gap-2 rounded-lg border border-white/20 bg-white/10 px-4 py-2 text-sm font-medium text-white transition-colors hover:bg-white/20"
          >
            <RotateCcw className="size-4" aria-hidden="true" />
            Spróbuj ponownie
          </button>
        )}
      </form>
      <div aria-live="polite">
        {answer && (
          <section className="rounded-xl border border-white/10 bg-slate-950/40 p-4">
            <h2 className="mb-2 text-lg font-semibold text-white">Odpowiedź</h2>
            <p className="text-sm whitespace-pre-line text-blue-100/90">{answer.answer}</p>
            {answer.limited && (
              <p className="mt-3 rounded-lg border border-amber-500/30 bg-amber-900/30 px-3 py-2 text-sm text-amber-200">
                {AI_CONTEXT_LIMITED_NOTICE}
              </p>
            )}
            {answer.sources.length > 0 && (
              <div className="mt-4">
                <h3 className="mb-2 text-sm font-semibold tracking-wide text-blue-100/80 uppercase">Źródła</h3>
                <ul className="space-y-3">
                  {answer.sources.map((source, index) => (
                    <SourceCard key={`${source.type}-${source.id}-${index}`} source={source} />
                  ))}
                </ul>
              </div>
            )}
          </section>
        )}
      </div>
    </div>
  );
}
