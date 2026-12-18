import { REVIEW_CRITERION_KEYS, type ReviewCriteria, type ReviewResult } from "./review-schema";
import type { ReviewUsage } from "./review";

export interface ReviewCommentMeta {
  model?: string;
  usage?: ReviewUsage;
  durationMs?: number;
}

export const MAX_COMMENT_CHARS = 60_000;
const TRUNCATION_MARKER =
  "\n\n_[Komentarz obcięty do limitu GitHuba; pełny wynik znajduje się w artefakcie `ai-review-result`.]_";

const CRITERION_LABELS: Record<keyof ReviewCriteria, string> = {
  implementationCorrectness: "Poprawność implementacji",
  idiomaticity: "Idiomatyczność i spójność ze stackiem",
  complexity: "Prostota i czytelność",
  testRiskCoverage: "Testy i pokrycie ryzyka",
  documentation: "Dokumentacja i obserwowalność",
  securitySafety: "Bezpieczeństwo, RLS i PII",
};

function toSingleLine(text: string): string {
  return text.replace(/\s*\n+\s*/g, " ").trim();
}

function formatTokenCount(value: number | null | undefined): string {
  return value === null || value === undefined ? "?" : String(value);
}

function formatDuration(ms: number): string {
  if (ms < 1000) return `${ms} ms`;
  return `${(ms / 1000).toFixed(1)} s`;
}

export function renderReviewComment(result: ReviewResult, meta: ReviewCommentMeta = {}): string {
  const verdictLabel = result.verdict === "pass" ? "PASS" : "FAIL";
  const headerLines: string[] = [
    `## AI Code Review — ${verdictLabel}`,
    "",
    `**Werdykt:** ${verdictLabel}`,
    "",
    "| Kryterium | Ocena |",
    "|---|---:|",
  ];

  for (const key of REVIEW_CRITERION_KEYS) {
    headerLines.push(`| ${CRITERION_LABELS[key]} | ${result.criteria[key].score}/10 |`);
  }

  const bodyLines: string[] = ["", "### Uzasadnienia", ""];
  for (const key of REVIEW_CRITERION_KEYS) {
    const criterion = result.criteria[key];
    bodyLines.push(`- **${CRITERION_LABELS[key]} (${criterion.score}/10):** ${toSingleLine(criterion.rationale)}`);
  }

  bodyLines.push("", "### Podsumowanie", "", result.summary.trim());

  const footerParts: string[] = [];
  if (meta.model) footerParts.push(`Model: \`${meta.model}\``);
  if (meta.usage) {
    footerParts.push(
      `Tokeny: ${formatTokenCount(meta.usage.inputTokens)}+${formatTokenCount(meta.usage.outputTokens)}`,
      `Koszt: ${meta.usage.costUsd === null ? "n/a" : `$${meta.usage.costUsd.toFixed(6)}`}`,
    );
  }
  if (meta.durationMs !== undefined) footerParts.push(`Czas: ${formatDuration(meta.durationMs)}`);

  const footerLines: string[] = ["", "_Automatyczny review AI — zweryfikuj uwagi przed merge._"];
  if (footerParts.length > 0) {
    footerLines.push(`_${footerParts.join(" · ")}_`);
  }

  const fullComment = `${[...headerLines, ...bodyLines, ...footerLines].join("\n")}\n`;
  if (fullComment.length <= MAX_COMMENT_CHARS) {
    return fullComment;
  }

  const prefix = `${headerLines.join("\n")}\n`;
  const suffix = `${TRUNCATION_MARKER}\n${footerLines.join("\n")}\n`;
  const availableBodyChars = MAX_COMMENT_CHARS - prefix.length - suffix.length;
  if (availableBodyChars <= 0) {
    return `${prefix.slice(0, MAX_COMMENT_CHARS)}\n`;
  }

  let truncatedBody = bodyLines.join("\n").slice(0, availableBodyChars);
  const lastNewline = truncatedBody.lastIndexOf("\n");
  if (lastNewline > availableBodyChars * 0.5) {
    truncatedBody = truncatedBody.slice(0, lastNewline);
  }
  return `${prefix}${truncatedBody}${suffix}`;
}
