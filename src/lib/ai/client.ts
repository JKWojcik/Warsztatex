import { AI_RECORDER_MIME_CANDIDATES } from "@/lib/ai/config";

const AUDIO_FILE_EXTENSIONS: Record<string, string> = {
  "audio/webm": "webm",
  "audio/mp4": "mp4",
  "audio/ogg": "ogg",
  "audio/mpeg": "mp3",
  "audio/mp3": "mp3",
  "audio/wav": "wav",
  "audio/x-wav": "wav",
};

export function selectRecorderMimeType(isSupported: (mime: string) => boolean): string | null {
  for (const mime of AI_RECORDER_MIME_CANDIDATES) {
    if (isSupported(mime)) {
      return mime;
    }
  }

  return null;
}

export function audioFilenameForMimeType(mime: string): string {
  const baseType = mime.split(";")[0].trim().toLowerCase();
  const extension = AUDIO_FILE_EXTENSIONS[baseType] ?? "webm";

  return `recording.${extension}`;
}

export function formatRecordingTime(seconds: number): string {
  const totalSeconds = Number.isFinite(seconds) && seconds > 0 ? Math.floor(seconds) : 0;
  const minutes = Math.floor(totalSeconds / 60);
  const remainder = totalSeconds % 60;

  return `${String(minutes).padStart(2, "0")}:${String(remainder).padStart(2, "0")}`;
}

export function computeAudioRms(samples: Iterable<number>): number {
  let sum = 0;
  let count = 0;

  for (const sample of samples) {
    sum += sample * sample;
    count += 1;
  }

  return count === 0 ? 0 : Math.sqrt(sum / count);
}
