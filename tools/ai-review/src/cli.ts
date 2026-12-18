import { readFile, writeFile, mkdir } from "node:fs/promises";
import { existsSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { REVIEW_CRITERION_KEYS } from "./review-schema";
import { renderReviewComment } from "./render-comment";
import { formatReviewError, ReviewError } from "./review-errors";
import { reviewDiff } from "./review";

interface CliOptions {
  diffFile?: string;
  title?: string;
  body?: string;
  titleFile?: string;
  bodyFile?: string;
  model?: string;
  jsonOut?: string;
  commentOut?: string;
}

const USAGE = `Usage: npm run review -- [options]

Options:
  --diff-file <path>   Read the unified diff from a file instead of stdin
  --title <text>       Pull request title (default: PR_TITLE env)
  --body <text>        Pull request description (default: PR_BODY env)
  --title-file <path>  Read the PR title from a file (overrides --title/env)
  --body-file <path>   Read the PR description from a file (overrides --body/env)
  --model <id>         OpenRouter model id (default: OPENROUTER_MODEL env or z-ai/glm-5.3:free)
  --json-out <path>    Write the review JSON to a file instead of stdout
  --comment-out <path> Write the Markdown PR comment to a file
  --help, -h           Show this help
`;

function loadEnvFiles(): void {
  if (typeof process.loadEnvFile !== "function") return;
  const envPaths = [
    fileURLToPath(new URL("../../../.env", import.meta.url)),
    fileURLToPath(new URL("../.env", import.meta.url)),
  ];
  for (const envPath of envPaths) {
    if (!existsSync(envPath)) continue;
    try {
      process.loadEnvFile(envPath);
    } catch {
      console.error(`[ai-review] Warning: could not load env file at ${envPath}`);
    }
  }
}

function parseArgs(argv: string[]): CliOptions {
  const options: CliOptions = {};
  let index = 0;
  while (index < argv.length) {
    const flag = argv[index];
    index += 1;
    if (!flag) continue;
    if (flag === "--help" || flag === "-h") {
      process.stdout.write(USAGE);
      process.exit(0);
    }
    const value = argv[index];
    const takeValue = (): string => {
      if (value === undefined) {
        throw new ReviewError("invalid_input", "invalid_arguments");
      }
      index += 1;
      return value;
    };
    switch (flag) {
      case "--diff-file":
        options.diffFile = takeValue();
        break;
      case "--title":
        options.title = takeValue();
        break;
      case "--body":
        options.body = takeValue();
        break;
      case "--title-file":
        options.titleFile = takeValue();
        break;
      case "--body-file":
        options.bodyFile = takeValue();
        break;
      case "--model":
        options.model = takeValue();
        break;
      case "--json-out":
        options.jsonOut = takeValue();
        break;
      case "--comment-out":
        options.commentOut = takeValue();
        break;
      default:
        throw new ReviewError("invalid_input", "invalid_arguments");
    }
  }
  return options;
}

async function readStdin(): Promise<string> {
  if (process.stdin.isTTY) {
    throw new ReviewError("invalid_input", "missing_diff");
  }
  const chunks: Buffer[] = [];
  for await (const chunk of process.stdin) {
    chunks.push(typeof chunk === "string" ? Buffer.from(chunk) : chunk);
  }
  return Buffer.concat(chunks).toString("utf8");
}

async function readTextFile(path: string): Promise<string> {
  try {
    return await readFile(resolve(path), "utf8");
  } catch {
    throw new ReviewError("io_error", "file_read_failed");
  }
}

async function writeOutputFile(path: string, content: string): Promise<void> {
  try {
    const outPath = resolve(path);
    await mkdir(dirname(outPath), { recursive: true });
    await writeFile(outPath, content, "utf8");
  } catch {
    throw new ReviewError("io_error", "file_write_failed");
  }
}

async function main(): Promise<void> {
  loadEnvFiles();
  const options = parseArgs(process.argv.slice(2));
  const diff = options.diffFile ? await readTextFile(options.diffFile) : await readStdin();
  if (!diff.trim()) {
    throw new ReviewError("invalid_input", "empty_diff");
  }

  const title = options.titleFile
    ? await readTextFile(options.titleFile)
    : (options.title ?? process.env.PR_TITLE ?? "");
  const body = options.bodyFile ? await readTextFile(options.bodyFile) : (options.body ?? process.env.PR_BODY ?? "");
  const run = await reviewDiff({ title, body, diff }, { model: options.model });

  const json = `${JSON.stringify(run.result, null, 2)}\n`;
  if (options.jsonOut) {
    await writeOutputFile(options.jsonOut, json);
  } else {
    process.stdout.write(json);
  }

  if (options.commentOut) {
    const comment = renderReviewComment(run.result, {
      model: run.model,
      usage: run.usage,
      durationMs: run.durationMs,
    });
    await writeOutputFile(options.commentOut, comment);
  }

  const scores = REVIEW_CRITERION_KEYS.map((key) => `${key}=${run.result.criteria[key].score}`).join(" ");
  const cost = run.usage.costUsd === null ? "n/a" : `$${run.usage.costUsd.toFixed(6)}`;
  console.error(
    `[ai-review] model=${run.model} verdict=${run.result.verdict} ${scores} tokens=${run.usage.inputTokens ?? "?"}+${run.usage.outputTokens ?? "?"} cost=${cost} durationMs=${run.durationMs} truncated=${run.truncated} diffChars=${run.originalDiffChars}`,
  );
}

main().catch((error: unknown) => {
  console.error(`[ai-review] ERROR: ${formatReviewError(error)}`);
  process.exitCode = 1;
});
