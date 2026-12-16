import type { APIRoute } from "astro";
import { AI_ASK_MAX_BODY_BYTES, AI_OPERATION_BUDGET_MS } from "@/lib/ai/config";
import { aiEnv } from "@/lib/ai/env";
import {
  AI_ANSWER_FAILED_MESSAGE,
  AI_DATA_FAILED_MESSAGE,
  AI_NOT_LOGGED_MESSAGE,
  AI_QUESTION_INVALID_MESSAGE,
  AI_RATE_LIMITED_MESSAGE,
  AI_REQUEST_INVALID_MESSAGE,
  AI_TIMEOUT_MESSAGE,
} from "@/lib/ai/messages";
import { runGroundedSearch, type GroundedSearchResult, type RunGroundedSearchInput } from "@/lib/ai/search";
import { cloneRequestWithinLimit, exceedsContentLength, parseAskPayload } from "@/lib/ai/validation";
import { getRequestLogger, withOperation } from "@/lib/observability";
import { createClient } from "@/lib/supabase";

const JSON_HEADERS = {
  "Content-Type": "application/json; charset=utf-8",
  "Cache-Control": "no-store",
};

function jsonResponse(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), { status, headers: JSON_HEADERS });
}

type SearchOutcome = GroundedSearchResult | { ok: false; error: { kind: "internal" } };

async function searchSafely(input: RunGroundedSearchInput): Promise<SearchOutcome> {
  try {
    return await runGroundedSearch(input);
  } catch {
    return { ok: false, error: { kind: "internal" } };
  }
}

export const POST: APIRoute = async (context) => {
  if (!context.locals.user) {
    return jsonResponse({ error: AI_NOT_LOGGED_MESSAGE }, 401);
  }

  if (exceedsContentLength(context.request.headers, AI_ASK_MAX_BODY_BYTES)) {
    return jsonResponse({ error: AI_REQUEST_INVALID_MESSAGE }, 400);
  }

  const boundedRequest = await cloneRequestWithinLimit(context.request, AI_ASK_MAX_BODY_BYTES);

  if (!boundedRequest) {
    return jsonResponse({ error: AI_REQUEST_INVALID_MESSAGE }, 400);
  }

  let payload: unknown;

  try {
    payload = await boundedRequest.json();
  } catch {
    return jsonResponse({ error: AI_REQUEST_INVALID_MESSAGE }, 400);
  }

  const parsed = parseAskPayload(payload);

  if (!parsed.ok) {
    return jsonResponse({ error: AI_QUESTION_INVALID_MESSAGE }, 400);
  }

  const logger = getRequestLogger(context.locals);
  const supabase = createClient(context.request.headers, context.cookies);

  if (!supabase) {
    logger.warn("ai.unavailable", { operation: "ai.search" });
    return jsonResponse({ error: AI_DATA_FAILED_MESSAGE }, 503);
  }

  const outcome = await withOperation(logger, { name: "ai.search", budgetMs: AI_OPERATION_BUDGET_MS }, async () => {
    const search = await searchSafely({
      supabase,
      question: parsed.question,
      config: { geminiApiKey: aiEnv.geminiApiKey, geminiModel: aiEnv.geminiModel },
    });

    if (search.ok) {
      return { status: 200 as const, body: search.result };
    }

    const error = search.error;

    if (error.kind === "internal") {
      logger.error("ai.search_failed", {
        operation: "ai.search",
        provider: "internal",
        errorCode: "internal",
      });
      return { status: 500 as const, body: { error: AI_ANSWER_FAILED_MESSAGE } };
    }

    if (error.kind === "data_failed") {
      logger.error("ai.search_failed", {
        operation: "ai.search",
        provider: "supabase",
        errorCode: error.errorCode,
      });
      return { status: 500 as const, body: { error: AI_DATA_FAILED_MESSAGE } };
    }

    if (error.kind === "timeout") {
      logger.warn("ai.search_timeout", {
        operation: "ai.search",
        provider: error.source === "data" ? "supabase" : "internal",
        errorCode: "timeout",
      });
      return { status: 504 as const, body: { error: AI_TIMEOUT_MESSAGE } };
    }

    if (error.code === "rate_limited") {
      logger.warn("ai.search_rate_limited", {
        operation: "ai.search",
        provider: "gemini",
        errorCode: error.code,
      });
      return { status: 429 as const, body: { error: AI_RATE_LIMITED_MESSAGE } };
    }

    if (error.code === "timeout") {
      logger.warn("ai.search_timeout", {
        operation: "ai.search",
        provider: "gemini",
        errorCode: "timeout",
      });
      return { status: 504 as const, body: { error: AI_TIMEOUT_MESSAGE } };
    }

    logger.error("ai.search_failed", {
      operation: "ai.search",
      provider: "gemini",
      errorCode: error.code,
    });
    return { status: 502 as const, body: { error: AI_ANSWER_FAILED_MESSAGE } };
  });

  return jsonResponse(outcome.body, outcome.status);
};
