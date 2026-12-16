import { describe, expect, it } from "vitest";
import {
  audioFilenameForMimeType,
  computeAudioRms,
  formatRecordingTime,
  selectRecorderMimeType,
} from "@/lib/ai/client";
import { AI_RECORDER_MIME_CANDIDATES } from "@/lib/ai/config";

describe("selectRecorderMimeType", () => {
  it("returns the first supported candidate in preference order", () => {
    const supported = new Set(["audio/mp4", "audio/webm;codecs=opus"]);

    expect(selectRecorderMimeType((mime) => supported.has(mime))).toBe("audio/webm;codecs=opus");
  });

  it("supports every candidate", () => {
    expect(selectRecorderMimeType(() => true)).toBe(AI_RECORDER_MIME_CANDIDATES[0]);
  });

  it("skips unsupported candidates and returns the first matching one", () => {
    expect(selectRecorderMimeType((mime) => mime === "audio/mp4")).toBe("audio/mp4");
  });

  it("returns null when no candidate is supported", () => {
    expect(selectRecorderMimeType(() => false)).toBeNull();
  });
});

describe("audioFilenameForMimeType", () => {
  const cases: [string, string][] = [
    ["audio/webm;codecs=opus", "webm"],
    ["audio/mp4", "mp4"],
    ["audio/ogg;codecs=opus", "ogg"],
    ["audio/mpeg", "mp3"],
    ["audio/wav", "wav"],
    ["application/octet-stream", "webm"],
  ];

  it.each(cases)("maps %j to the .%s extension", (mime, extension) => {
    expect(audioFilenameForMimeType(mime)).toBe(`recording.${extension}`);
  });
});

describe("formatRecordingTime", () => {
  const cases: [number, string][] = [
    [0, "00:00"],
    [5, "00:05"],
    [60, "01:00"],
    [125, "02:05"],
  ];

  it.each(cases)("formats %d seconds as %s", (seconds, expected) => {
    expect(formatRecordingTime(seconds)).toBe(expected);
  });
});

describe("computeAudioRms", () => {
  it("returns zero for silence and empty input", () => {
    expect(computeAudioRms([])).toBe(0);
    expect(computeAudioRms([0, 0, 0, 0])).toBe(0);
  });

  it("returns the root mean square of the samples", () => {
    expect(computeAudioRms([1, -1, 1, -1])).toBe(1);
    expect(computeAudioRms([0.5, -0.5])).toBe(0.5);
    expect(computeAudioRms([0.3, 0.4])).toBeCloseTo(Math.sqrt(0.125));
  });
});
