import { Output, ToolLoopAgent, isStepCount } from "ai";
import { createOpenRouter } from "@openrouter/ai-sdk-provider";
import { classifyReviewError, ReviewError } from "./review-errors";
import {
  REVIEWER_PROMPT,
  ReviewResult as ReviewResultSchema,
  validateReviewResult,
  type ReviewResult,
} from "./review-schema";

export const DEFAULT_MODEL = "openrouter/free";
export const MAX_DIFF_CHARS_DEFAULT = 60_000;

export interface ReviewInput {
  title?: string;
  body?: string;
  diff: string;
}

export interface ReviewOptions {
  model?: string;
  apiKey?: string;
}

export interface ReviewUsage {
  inputTokens: number | null;
  outputTokens: number | null;
  totalTokens: number | null;
  costUsd: number | null;
}

export interface ReviewRunResult {
  model: string;
  result: ReviewResult;
  usage: ReviewUsage;
  durationMs: number;
  truncated: boolean;
  originalDiffChars: number;
}

export interface PreparedDiff {
  diff: string;
  truncated: boolean;
  originalLength: number;
}

export function getMaxDiffChars(): number {
  const raw = process.env.MAX_DIFF_CHARS;
  if (!raw) return MAX_DIFF_CHARS_DEFAULT;
  const parsed = Number.parseInt(raw, 10);
  return Number.isFinite(parsed) && parsed > 0 ? parsed : MAX_DIFF_CHARS_DEFAULT;
}

export function truncateDiff(diff: string): PreparedDiff {
  const maxChars = getMaxDiffChars();
  if (diff.length <= maxChars) {
    return { diff, truncated: false, originalLength: diff.length };
  }
  const omitted = diff.length - maxChars;
  return {
    diff: `${diff.slice(0, maxChars)}\n\n[DIFF TRUNCATED: ${omitted} characters omitted]`,
    truncated: true,
    originalLength: diff.length,
  };
}

export function buildReviewPrompt(input: ReviewInput): string {
  const title = input.title?.trim() || "(not provided)";
  const body = input.body?.trim() || "(not provided)";
  return `<pr_title>
${title}
</pr_title>

<pr_description>
${body}
</pr_description>

<diff>
${input.diff}
</diff>`;
}

function extractOpenRouterCost(
  steps: readonly { providerMetadata?: unknown }[],
  fallbackMetadata?: unknown,
): number | null {
  let total = 0;
  let found = false;

  const collect = (metadata: unknown): void => {
    if (!metadata || typeof metadata !== "object") return;
    const openrouter = (metadata as Record<string, unknown>).openrouter;
    if (!openrouter || typeof openrouter !== "object") return;
    const usage = (openrouter as Record<string, unknown>).usage;
    if (!usage || typeof usage !== "object") return;
    const cost = (usage as Record<string, unknown>).cost;
    if (typeof cost === "number" && Number.isFinite(cost)) {
      total += cost;
      found = true;
    }
  };

  if (steps.length > 0) {
    for (const step of steps) collect(step.providerMetadata);
  } else {
    collect(fallbackMetadata);
  }

  return found ? total : null;
}

async function runProviderCall<T>(run: () => Promise<T>): Promise<T> {
  try {
    return await run();
  } catch (error: unknown) {
    if (error instanceof ReviewError) throw error;
    throw new ReviewError(classifyReviewError(error));
  }
}

function parseReviewResult(output: unknown): ReviewResult {
  try {
    return validateReviewResult(ReviewResultSchema.parse(output));
  } catch {
    throw new ReviewError("validation_error", "invalid_result");
  }
}

export async function reviewDiff(input: ReviewInput, options: ReviewOptions = {}): Promise<ReviewRunResult> {
  const apiKey = options.apiKey ?? process.env.OPENROUTER_API_KEY;
  if (!apiKey?.trim()) {
    throw new ReviewError("config_error", "missing_api_key");
  }

  const prepared = truncateDiff(input.diff);
  if (!prepared.diff.trim()) {
    throw new ReviewError("invalid_input", "empty_diff");
  }

  const modelId = options.model?.trim() || process.env.OPENROUTER_MODEL?.trim() || DEFAULT_MODEL;
  const provider = createOpenRouter({
    apiKey: apiKey.trim(),
    appName: "Warsztatex AI Review",
    compatibility: "strict",
  });
  const model = provider(modelId, { usage: { include: true } });

  const reviewer = new ToolLoopAgent({
    model,
    instructions: REVIEWER_PROMPT,
    tools: {},
    maxRetries: 0,
    output: Output.object({
      schema: ReviewResultSchema,
      name: "review_result",
      description: "Structured code review result with six scored criteria, a verdict, and a summary.",
    }),
    stopWhen: isStepCount(2),
  });

  const startedAt = performance.now();
  const response = await runProviderCall(() =>
    reviewer.generate({
      prompt: buildReviewPrompt({ title: input.title, body: input.body, diff: prepared.diff }),
      timeout: 600_000,
    }),
  );
  const durationMs = Math.round(performance.now() - startedAt);
  let rawOutput: unknown;
  try {
    rawOutput = response.output;
  } catch (error: unknown) {
    throw new ReviewError(classifyReviewError(error));
  }
  const result = parseReviewResult(rawOutput);

  return {
    model: modelId,
    result,
    usage: {
      inputTokens: response.usage.inputTokens ?? null,
      outputTokens: response.usage.outputTokens ?? null,
      totalTokens: response.usage.totalTokens ?? null,
      costUsd: extractOpenRouterCost(response.steps, response.providerMetadata),
    },
    durationMs,
    truncated: prepared.truncated,
    originalDiffChars: prepared.originalLength,
  };
}
