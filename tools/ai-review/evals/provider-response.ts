import type { ReviewRunResult } from "../src/review";
import { formatReviewError } from "../src/review-errors";
import type { ReviewResult } from "../src/review-schema";

export interface EvalTokenUsage {
  total: number;
  prompt: number;
  completion: number;
}

export interface EvalProviderResponse {
  output: string;
  tokenUsage: EvalTokenUsage;
  cost: number;
  latencyMs: number;
  metadata: {
    model: string;
    verdict: ReviewResult["verdict"];
    truncated: boolean;
    originalDiffChars: number;
    costUsd: number | null;
  };
}

export interface EvalProviderError {
  error: string;
  latencyMs?: number;
}

export function toEvalResponse(run: ReviewRunResult): EvalProviderResponse {
  return {
    output: JSON.stringify(run.result),
    tokenUsage: {
      total: run.usage.totalTokens ?? 0,
      prompt: run.usage.inputTokens ?? 0,
      completion: run.usage.outputTokens ?? 0,
    },
    cost: run.usage.costUsd ?? 0,
    latencyMs: run.durationMs,
    metadata: {
      model: run.model,
      verdict: run.result.verdict,
      truncated: run.truncated,
      originalDiffChars: run.originalDiffChars,
      costUsd: run.usage.costUsd,
    },
  };
}

export function toEvalError(error: unknown, latencyMs?: number): EvalProviderError {
  const message = formatReviewError(error);
  return latencyMs === undefined ? { error: message } : { error: message, latencyMs };
}
