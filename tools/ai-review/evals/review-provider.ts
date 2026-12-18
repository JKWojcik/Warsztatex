import type { ApiProvider, CallApiContextParams, ProviderOptions, ProviderResponse } from "promptfoo";
import { reviewDiff } from "../src/review";
import { toEvalError, toEvalResponse } from "./provider-response";

export interface ReviewEvalConfig {
  model?: string;
}

function readStringVar(vars: Record<string, unknown>, key: string): string | undefined {
  const value = vars[key];
  return typeof value === "string" ? value : undefined;
}

export default class ReviewEvalProvider implements ApiProvider {
  private readonly providerId: string;
  private readonly model: string;
  readonly label: string;

  constructor(options: ProviderOptions<ReviewEvalConfig>) {
    const model = typeof options.config?.model === "string" ? options.config.model.trim() : "";
    if (!model) {
      throw new Error("review eval provider requires config.model");
    }
    this.model = model;
    this.providerId = options.id ?? `ai-review:${model}`;
    this.label = options.label ?? model;
  }

  id(): string {
    return this.providerId;
  }

  async callApi(_prompt: string, context?: CallApiContextParams): Promise<ProviderResponse> {
    const startedAt = performance.now();
    try {
      const vars = context?.vars ?? {};
      const input = {
        title: readStringVar(vars, "title"),
        body: readStringVar(vars, "body"),
        diff: readStringVar(vars, "diff") ?? "",
      };
      const run = await reviewDiff(input, { model: this.model });
      return toEvalResponse(run);
    } catch (error: unknown) {
      const latencyMs = Math.round(performance.now() - startedAt);
      return toEvalError(error, latencyMs);
    }
  }
}
