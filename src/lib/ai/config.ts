export const AI_QUESTION_MAX_LENGTH = 500;
export const AI_ANSWER_MAX_LENGTH = 4000;
export const AI_CITATIONS_MAX = 20;

export const AI_AUDIO_MAX_SECONDS = 60;
export const AI_AUDIO_MAX_BYTES = 5 * 1024 * 1024;
export const AI_AUDIO_SILENCE_MS = 1800;
export const AI_AUDIO_SILENCE_THRESHOLD = 0.02;
export const AI_AUDIO_VAD_INTERVAL_MS = 100;
export const AI_ASK_MAX_BODY_BYTES = 8 * 1024;
export const AI_TRANSCRIBE_MAX_BODY_BYTES = AI_AUDIO_MAX_BYTES + 64 * 1024;
export const AI_AUDIO_MIME_TYPES: readonly string[] = [
  "audio/webm",
  "audio/mp4",
  "audio/ogg",
  "audio/mpeg",
  "audio/wav",
  "audio/x-wav",
];

export const AI_CONTEXT_MAX_CHARS = 60_000;
export const AI_FETCH_PAGE_SIZE = 500;
export const AI_MAX_SCAN_ROWS = 2000;
export const AI_PREFILTER_ROW_LIMIT = 200;
export const AI_PREFILTER_RELATION_LIMIT = 50;

export const AI_SEARCH_TERM_MIN_LENGTH = 3;
export const AI_SEARCH_TERMS_MAX = 8;

export const AI_OPERATION_BUDGET_MS = 28_000;
export const AI_REQUEST_DEADLINE_MS = 27_000;
export const AI_LLM_TIMEOUT_MS = 25_000;
export const AI_STT_TIMEOUT_MS = 25_000;

export const DEFAULT_GEMINI_MODEL = "gemini-3.5-flash-lite";
export const DEFAULT_GROQ_STT_MODEL = "whisper-large-v3-turbo";
export const AI_RECORDER_MIME_CANDIDATES: readonly string[] = [
  "audio/webm;codecs=opus",
  "audio/webm",
  "audio/mp4",
  "audio/ogg;codecs=opus",
];
