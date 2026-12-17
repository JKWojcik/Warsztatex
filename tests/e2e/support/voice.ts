import { Buffer } from "node:buffer";
import type { Page, Route } from "@playwright/test";
import {
  AI_MIC_DENIED_MESSAGE,
  AI_MIC_UNSUPPORTED_MESSAGE,
  AI_RECORDING_LIMIT_MESSAGE,
  AI_RECORDING_LISTENING_MESSAGE,
  AI_RECORDING_SILENCE_HINT,
  AI_TRANSCRIBE_FAILED_MESSAGE,
} from "../../../src/lib/ai/messages";

export {
  AI_MIC_DENIED_MESSAGE,
  AI_MIC_UNSUPPORTED_MESSAGE,
  AI_RECORDING_LIMIT_MESSAGE,
  AI_RECORDING_LISTENING_MESSAGE,
  AI_RECORDING_SILENCE_HINT,
  AI_TRANSCRIBE_FAILED_MESSAGE,
};

export const fakeMediaLaunchOptions: { launchOptions: { args: string[] } } = {
  launchOptions: {
    args: ["--use-fake-ui-for-media-stream", "--use-fake-device-for-media-stream"],
  },
};

export const VOICE_LABELS = {
  recordButton: "Nagraj głosem",
  stopRecordingButton: "Zatrzymaj nagrywanie",
  listeningStatus: AI_RECORDING_LISTENING_MESSAGE,
  questionField: "Pytanie",
  askButton: "Zapytaj",
  answerHeading: "Odpowiedź",
  retryButton: "Spróbuj ponownie",
};

export interface CapturedVoiceRequest {
  body: Buffer | null;
  headers: Record<string, string>;
}

export interface StubJsonResponse {
  status?: number;
  json: unknown;
}

export interface StubBodyResponse {
  status?: number;
  body: string;
  contentType?: string;
}

export type StubVoiceResponse = StubJsonResponse | StubBodyResponse;

export interface VoiceStubCall {
  index: number;
  request: CapturedVoiceRequest;
}

export type VoiceStubResponder = (call: VoiceStubCall) => StubVoiceResponse;

export type VoiceStubSpec = StubVoiceResponse | StubVoiceResponse[] | VoiceStubResponder;

export interface StubVoiceRoutesOptions {
  transcribe: VoiceStubSpec;
  ask?: VoiceStubSpec;
}

export interface VoiceRoutesHandle {
  readonly transcribeCalls: number;
  readonly askCalls: number;
  readonly transcribeRequests: readonly CapturedVoiceRequest[];
  readonly askRequests: readonly CapturedVoiceRequest[];
}

export interface MultipartPart {
  name: string | null;
  filename: string | null;
  contentType: string | null;
  data: Buffer;
}

export type VoiceSpiesMode = "vad-running" | "no-audio-context";

export interface InstallVoiceSpiesOptions {
  mode: VoiceSpiesMode;
  getUserMediaErrorName?: string;
  mediaRecorderUnsupported?: boolean;
  audioLevel?: number;
}

export interface VoiceTrackSpySnapshot {
  kind: string;
  readyState: MediaStreamTrackState;
  stopCalls: number;
}

export interface VoiceAudioContextSpySnapshot {
  created: number;
  closed: number;
  resumed: number;
  state: string | null;
}

export interface VoiceSpiesSnapshot {
  getUserMediaCalls: number;
  mediaRecorderIsTypeSupportedCalls: number;
  tracks: VoiceTrackSpySnapshot[];
  audioContext: VoiceAudioContextSpySnapshot;
}

interface VoiceSpyScriptOptions {
  mode: VoiceSpiesMode;
  getUserMediaErrorName: string | null;
  mediaRecorderUnsupported: boolean;
  audioLevel: number;
}

interface VoiceTrackSpyEntry {
  track: MediaStreamTrack;
  stopCalls: number;
}

interface VoiceSpyState {
  getUserMediaCalls: number;
  mediaRecorderIsTypeSupportedCalls: number;
  tracks: VoiceTrackSpyEntry[];
  audioContext: VoiceAudioContextSpySnapshot;
}

interface VoiceTestBridge {
  setAudioLevel(level: number): void;
  getState(): VoiceSpiesSnapshot;
}

const DEFAULT_ASK_SPEC: StubVoiceResponse = {
  json: { answer: "Nie powinno zostać wysłane.", sources: [], limited: false },
};

export async function waitForAskPanelHydration(page: Page): Promise<void> {
  await page.locator("[data-ask-panel]").waitFor();
  await page.waitForFunction(() => !document.querySelector("astro-island[ssr]"));
}

export async function stubVoiceRoutes(page: Page, options: StubVoiceRoutesOptions): Promise<VoiceRoutesHandle> {
  const transcribeRequests: CapturedVoiceRequest[] = [];
  const askRequests: CapturedVoiceRequest[] = [];

  await page.route("**/api/ai/transcribe", async (route) => {
    const request = await captureVoiceRequest(route);
    const call: VoiceStubCall = { index: transcribeRequests.length, request };
    transcribeRequests.push(request);
    await fulfillStubResponse(route, resolveStubResponse(options.transcribe, call));
  });

  await page.route("**/api/ai/ask", async (route) => {
    const request = await captureVoiceRequest(route);
    const call: VoiceStubCall = { index: askRequests.length, request };
    askRequests.push(request);
    await fulfillStubResponse(route, resolveStubResponse(options.ask ?? DEFAULT_ASK_SPEC, call));
  });

  return {
    get transcribeCalls() {
      return transcribeRequests.length;
    },
    get askCalls() {
      return askRequests.length;
    },
    transcribeRequests,
    askRequests,
  };
}

export function readMultipartPart(body: Buffer | null, fieldName: string): MultipartPart | null {
  if (body === null) {
    return null;
  }

  const raw = body.toString("latin1");
  const firstLineEnd = raw.indexOf("\r\n");

  if (!raw.startsWith("--") || firstLineEnd < 0) {
    return null;
  }

  const delimiter = raw.slice(0, firstLineEnd);

  for (const section of raw.split(delimiter).slice(1)) {
    if (section.startsWith("--")) {
      break;
    }

    const content = section.startsWith("\r\n") ? section.slice(2) : section;
    const headersEnd = content.indexOf("\r\n\r\n");

    if (headersEnd < 0) {
      continue;
    }

    const headerText = content.slice(0, headersEnd);
    const disposition = readHeaderValue(headerText, "Content-Disposition") ?? "";
    const nameMatch = /name="([^"]*)"/.exec(disposition);

    if (nameMatch?.[1] !== fieldName) {
      continue;
    }

    const payload = content.slice(headersEnd + 4).replace(/\r\n$/, "");
    const filenameMatch = /filename="([^"]*)"/.exec(disposition);

    return {
      name: nameMatch[1],
      filename: filenameMatch ? filenameMatch[1] : null,
      contentType: readHeaderValue(headerText, "Content-Type"),
      data: Buffer.from(payload, "latin1"),
    };
  }

  return null;
}

export async function installVoiceSpies(page: Page, options: InstallVoiceSpiesOptions): Promise<void> {
  const scriptOptions: VoiceSpyScriptOptions = {
    mode: options.mode,
    getUserMediaErrorName: options.getUserMediaErrorName ?? null,
    mediaRecorderUnsupported: options.mediaRecorderUnsupported ?? false,
    audioLevel: options.audioLevel ?? 0,
  };

  await page.addInitScript((config: VoiceSpyScriptOptions) => {
    const spies: VoiceSpyState = {
      getUserMediaCalls: 0,
      mediaRecorderIsTypeSupportedCalls: 0,
      tracks: [],
      audioContext: { created: 0, closed: 0, resumed: 0, state: null },
    };
    let audioLevel = config.audioLevel;

    const bridge: VoiceTestBridge = {
      setAudioLevel(level: number): void {
        audioLevel = Math.min(1, Math.max(0, level));
      },
      getState(): VoiceSpiesSnapshot {
        return {
          getUserMediaCalls: spies.getUserMediaCalls,
          mediaRecorderIsTypeSupportedCalls: spies.mediaRecorderIsTypeSupportedCalls,
          tracks: spies.tracks.map((entry) => ({
            kind: entry.track.kind,
            readyState: entry.track.readyState,
            stopCalls: entry.stopCalls,
          })),
          audioContext: { ...spies.audioContext },
        };
      },
    };

    Object.defineProperty(globalThis, "__voiceTest", {
      value: bridge,
      configurable: true,
      writable: true,
    });

    if (config.mode === "no-audio-context") {
      Object.defineProperty(globalThis, "AudioContext", {
        value: undefined,
        configurable: true,
        writable: true,
      });
    } else {
      class FakeMediaStreamAudioSourceNode {
        connect(destination: unknown): unknown {
          return destination;
        }
      }

      class FakeAnalyserNode {
        fftSize = 2048;

        getFloatTimeDomainData(samples: Float32Array): void {
          const level = audioLevel;

          for (let index = 0; index < samples.length; index += 1) {
            samples[index] = level;
          }
        }
      }

      class FakeAudioContext {
        state: "running" | "closed" = "running";

        constructor() {
          spies.audioContext.created += 1;
          spies.audioContext.state = this.state;
        }

        createMediaStreamSource(_stream: MediaStream): FakeMediaStreamAudioSourceNode {
          return new FakeMediaStreamAudioSourceNode();
        }

        createAnalyser(): FakeAnalyserNode {
          return new FakeAnalyserNode();
        }

        resume(): Promise<void> {
          spies.audioContext.resumed += 1;
          this.state = "running";
          spies.audioContext.state = this.state;
          return Promise.resolve();
        }

        close(): Promise<void> {
          spies.audioContext.closed += 1;
          this.state = "closed";
          spies.audioContext.state = this.state;
          return Promise.resolve();
        }
      }

      Object.defineProperty(globalThis, "AudioContext", {
        value: FakeAudioContext,
        configurable: true,
        writable: true,
      });
    }

    const recorderCtor = (globalThis as { MediaRecorder?: typeof MediaRecorder }).MediaRecorder;

    if (recorderCtor) {
      const originalIsTypeSupported = recorderCtor.isTypeSupported.bind(recorderCtor);

      recorderCtor.isTypeSupported = (mimeType: string): boolean => {
        spies.mediaRecorderIsTypeSupportedCalls += 1;
        return config.mediaRecorderUnsupported ? false : originalIsTypeSupported(mimeType);
      };
    }

    const mediaDevices = (
      globalThis as {
        navigator?: {
          mediaDevices?: {
            getUserMedia?: (constraints?: MediaStreamConstraints) => Promise<MediaStream>;
          };
        };
      }
    ).navigator?.mediaDevices;

    if (mediaDevices?.getUserMedia) {
      const originalGetUserMedia = mediaDevices.getUserMedia.bind(mediaDevices);
      const wrappedTracks = new WeakSet<MediaStreamTrack>();

      const wrapTrack = (track: MediaStreamTrack): void => {
        if (wrappedTracks.has(track)) {
          return;
        }

        wrappedTracks.add(track);
        const entry: VoiceTrackSpyEntry = { track, stopCalls: 0 };
        spies.tracks.push(entry);
        const originalStop = track.stop.bind(track);

        track.stop = (): void => {
          entry.stopCalls += 1;
          originalStop();
        };
      };

      mediaDevices.getUserMedia = (constraints?: MediaStreamConstraints): Promise<MediaStream> => {
        spies.getUserMediaCalls += 1;

        if (config.getUserMediaErrorName !== null) {
          return Promise.reject(new DOMException("Voice test microphone rejected", config.getUserMediaErrorName));
        }

        return originalGetUserMedia(constraints).then((stream) => {
          for (const track of stream.getTracks()) {
            wrapTrack(track);
          }

          return stream;
        });
      };
    }
  }, scriptOptions);
}

export async function readVoiceSpies(page: Page): Promise<VoiceSpiesSnapshot> {
  const snapshot = await page.evaluate(() => {
    const bridge = (globalThis as { __voiceTest?: VoiceTestBridge }).__voiceTest;

    if (!bridge) {
      throw new Error("installVoiceSpies must run before navigation");
    }

    return bridge.getState();
  });

  return snapshot;
}

export async function setVoiceAudioLevel(page: Page, level: number): Promise<void> {
  await page.evaluate((value: number) => {
    const bridge = (globalThis as { __voiceTest?: VoiceTestBridge }).__voiceTest;

    if (!bridge) {
      throw new Error("installVoiceSpies must run before setting the audio level");
    }

    bridge.setAudioLevel(value);
  }, level);
}

export async function installVoiceClock(page: Page): Promise<void> {
  await page.clock.install();
}

export async function advanceVoiceClock(page: Page, ms: number): Promise<void> {
  await page.clock.runFor(ms);
}

async function captureVoiceRequest(route: Route): Promise<CapturedVoiceRequest> {
  const request = route.request();
  const rawBody = request.postDataBuffer();

  return {
    body: rawBody === null ? null : Buffer.from(rawBody),
    headers: await request.allHeaders(),
  };
}

function resolveStubResponse(spec: VoiceStubSpec, call: VoiceStubCall): StubVoiceResponse {
  if (typeof spec === "function") {
    return spec(call);
  }

  if (Array.isArray(spec)) {
    if (spec.length === 0) {
      throw new Error("stubVoiceRoutes requires at least one response");
    }

    return spec[Math.min(call.index, spec.length - 1)];
  }

  return spec;
}

async function fulfillStubResponse(route: Route, response: StubVoiceResponse): Promise<void> {
  if ("json" in response) {
    await route.fulfill({
      status: response.status ?? 200,
      json: response.json,
    });
    return;
  }

  await route.fulfill({
    status: response.status ?? 200,
    contentType: response.contentType ?? "application/json; charset=utf-8",
    body: response.body,
  });
}

function readHeaderValue(headers: string, name: string): string | null {
  const prefix = `${name.toLowerCase()}:`;
  const line = headers.split("\r\n").find((header) => header.toLowerCase().startsWith(prefix));

  return line ? line.slice(prefix.length).trim() : null;
}
