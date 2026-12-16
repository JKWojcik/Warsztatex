import type { SupabaseClient } from "@supabase/supabase-js";
import { loadAccountData } from "@/lib/ai/account-data";
import { AI_LLM_TIMEOUT_MS, AI_REQUEST_DEADLINE_MS } from "@/lib/ai/config";
import { generateGroundedAnswer } from "@/lib/ai/gemini";
import { hasAnyAccountData, resolveGroundedAnswer, serializeAccountData } from "@/lib/ai/grounding";
import { AI_NO_DATA_MESSAGE, AI_NO_MATCH_MESSAGE } from "@/lib/ai/messages";
import type { AiAskResult, ProviderErrorCode } from "@/lib/ai/types";
import type { Database } from "@/lib/database.types";

export interface GroundedSearchConfig {
  geminiApiKey: string;
  geminiModel: string;
}

export interface RunGroundedSearchInput {
  supabase: SupabaseClient<Database>;
  question: string;
  config: GroundedSearchConfig;
  now?: () => number;
  fetchImpl?: typeof fetch;
}

export type GroundedSearchError =
  | { kind: "data_failed"; errorCode: string | null }
  | { kind: "timeout"; source: "data" | "deadline" }
  | { kind: "provider"; provider: "gemini"; code: ProviderErrorCode };

export type GroundedSearchResult = { ok: true; result: AiAskResult } | { ok: false; error: GroundedSearchError };

export async function runGroundedSearch({
  supabase,
  question,
  config,
  now = () => performance.now(),
  fetchImpl,
}: RunGroundedSearchInput): Promise<GroundedSearchResult> {
  const startedAt = now();
  const controller = new AbortController();
  const timeoutId = setTimeout(() => {
    controller.abort();
  }, AI_REQUEST_DEADLINE_MS);

  try {
    const loaded = await loadAccountData(supabase, question, controller.signal);

    if (!loaded.ok) {
      if (loaded.timedOut) {
        return { ok: false, error: { kind: "timeout", source: "data" } };
      }

      return { ok: false, error: { kind: "data_failed", errorCode: loaded.errorCode } };
    }

    if (!hasAnyAccountData(loaded.data)) {
      return {
        ok: true,
        result: loaded.limited
          ? { answer: AI_NO_MATCH_MESSAGE, sources: [], limited: true }
          : { answer: AI_NO_DATA_MESSAGE, sources: [], limited: false },
      };
    }

    const serialized = serializeAccountData(loaded.data);
    const limited = loaded.limited || serialized.limited;
    const remainingMs = AI_REQUEST_DEADLINE_MS - (now() - startedAt);

    if (remainingMs <= 0 || controller.signal.aborted) {
      return { ok: false, error: { kind: "timeout", source: "deadline" } };
    }

    const providerResult = await generateGroundedAnswer({
      apiKey: config.geminiApiKey,
      model: config.geminiModel,
      question,
      contextText: serialized.text,
      limited,
      timeoutMs: Math.min(remainingMs, AI_LLM_TIMEOUT_MS),
      fetchImpl,
    });

    if (!providerResult.ok) {
      return {
        ok: false,
        error: { kind: "provider", provider: "gemini", code: providerResult.error.code },
      };
    }

    const result = resolveGroundedAnswer({
      answer: providerResult.value.answer,
      citations: providerResult.value.citations,
      data: serialized.included,
      limited,
    });

    return { ok: true, result };
  } finally {
    clearTimeout(timeoutId);
  }
}
