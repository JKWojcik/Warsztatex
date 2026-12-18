import { spawn } from "node:child_process";
import { existsSync, mkdirSync, readFileSync, rmSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const EVALS_DIR = dirname(fileURLToPath(import.meta.url));
const TOOL_DIR = resolve(EVALS_DIR, "..");
const ENV_PATHS = [resolve(TOOL_DIR, "..", "..", ".env"), resolve(TOOL_DIR, ".env")];
const PROMPTFOO_ENTRYPOINT = join(TOOL_DIR, "node_modules", "promptfoo", "dist", "src", "entrypoint.js");
const CONFIG_PATH = join(EVALS_DIR, "promptfooconfig.yaml");
const RESULTS_DIR = join(EVALS_DIR, ".promptfoo");
const RESULTS_PATH = join(RESULTS_DIR, "results.json");

interface EvalResultRow {
  testIdx?: number;
  testCase?: { description?: string };
  provider?: { id?: string; label?: string };
  success?: boolean;
  cost?: number;
  latencyMs?: number;
  response?: { latencyMs?: number };
}

interface EvalOutputFile {
  results?: { results?: EvalResultRow[] } | EvalResultRow[];
}

function loadEnvFiles(): void {
  if (typeof process.loadEnvFile !== "function") return;
  for (const envPath of ENV_PATHS) {
    if (!existsSync(envPath)) continue;
    try {
      process.loadEnvFile(envPath);
    } catch {
      process.stderr.write("[ai-review] eval: could not load an env file\n");
    }
  }
}

function hasApiKey(): boolean {
  return typeof process.env.OPENROUTER_API_KEY === "string" && process.env.OPENROUTER_API_KEY.trim().length > 0;
}

function extractRows(payload: unknown): EvalResultRow[] {
  if (!payload || typeof payload !== "object") return [];
  const results = (payload as EvalOutputFile).results;
  if (Array.isArray(results)) return results;
  if (results && typeof results === "object" && Array.isArray((results as { results?: unknown }).results)) {
    return (results as { results: EvalResultRow[] }).results;
  }
  return [];
}

function formatUsd(value: number): string {
  if (!Number.isFinite(value) || value === 0) return "$0.00";
  return `$${value.toFixed(6)}`;
}

function formatSeconds(latencyMs: number): string {
  if (!Number.isFinite(latencyMs) || latencyMs <= 0) return "0.0s";
  return `${(latencyMs / 1000).toFixed(1)}s`;
}

function renderMatrix(rows: EvalResultRow[]): string {
  if (rows.length === 0) return "[ai-review] eval: no result rows to display\n";
  const providers: string[] = [];
  const tests: string[] = [];
  const cells = new Map<string, string>();
  for (const row of rows) {
    const provider = row.provider?.label || row.provider?.id || "unknown-provider";
    const test = row.testCase?.description || `test #${(row.testIdx ?? 0) + 1}`;
    if (!providers.includes(provider)) providers.push(provider);
    if (!tests.includes(test)) tests.push(test);
    const latency = typeof row.latencyMs === "number" ? row.latencyMs : (row.response?.latencyMs ?? 0);
    const cost = typeof row.cost === "number" ? row.cost : 0;
    const status = row.success ? "PASS" : "FAIL";
    cells.set(`${test}\u0000${provider}`, `${status} | ${formatUsd(cost)} | ${formatSeconds(latency)}`);
  }
  const matrix: string[][] = [["Fixture", ...providers]];
  for (const test of tests) {
    matrix.push([test, ...providers.map((provider) => cells.get(`${test}\u0000${provider}`) ?? "-")]);
  }
  const widths = matrix[0]?.map((_, column) => Math.max(...matrix.map((row) => (row[column] ?? "").length))) ?? [];
  const table = matrix.map((row) => row.map((cell, column) => cell.padEnd(widths[column] ?? 0)).join(" | ")).join("\n");
  return `Fixture × model (PASS/FAIL | cost USD | time):\n${table}\n`;
}

function readMatrix(): { rowCount: number; text: string } | null {
  if (!existsSync(RESULTS_PATH)) return null;
  try {
    const payload: unknown = JSON.parse(readFileSync(RESULTS_PATH, "utf8"));
    const rows = extractRows(payload);
    return { rowCount: rows.length, text: renderMatrix(rows) };
  } catch {
    return { rowCount: 0, text: "[ai-review] eval: could not read results JSON for matrix summary\n" };
  }
}

function runPromptfoo(extraArgs: string[]): Promise<number> {
  return new Promise((resolveExit) => {
    const child = spawn(
      process.execPath,
      [
        PROMPTFOO_ENTRYPOINT,
        "eval",
        "-c",
        CONFIG_PATH,
        "--no-cache",
        "--no-write",
        "--no-table",
        "--output",
        RESULTS_PATH,
        ...extraArgs,
      ],
      {
        cwd: TOOL_DIR,
        env: {
          ...process.env,
          PROMPTFOO_DISABLE_TEMPLATING: "true",
          PROMPTFOO_DISABLE_TELEMETRY: "true",
          PROMPTFOO_DISABLE_UPDATE: "true",
        },
        stdio: "inherit",
      },
    );
    let settled = false;
    const finish = (code: number): void => {
      if (settled) return;
      settled = true;
      resolveExit(code);
    };
    child.on("error", () => {
      process.stderr.write("[ai-review] eval: could not start promptfoo; run npm --prefix tools/ai-review install\n");
      finish(1);
    });
    child.on("close", (code, signal) => {
      finish(code ?? (signal ? 1 : 0));
    });
  });
}

async function main(): Promise<number> {
  loadEnvFiles();
  const extraArgs = process.argv.slice(2);
  const helpRequested = extraArgs.includes("--help") || extraArgs.includes("-h");
  if (!helpRequested && !hasApiKey()) {
    process.stderr.write(
      "[ai-review] eval: OPENROUTER_API_KEY is not set; add it to root .env or tools/ai-review/.env\n",
    );
    return 1;
  }
  if (!existsSync(PROMPTFOO_ENTRYPOINT)) {
    process.stderr.write("[ai-review] eval: promptfoo is not installed; run npm --prefix tools/ai-review install\n");
    return 1;
  }
  if (!existsSync(CONFIG_PATH)) {
    process.stderr.write("[ai-review] eval: promptfooconfig.yaml is missing\n");
    return 1;
  }
  if (!helpRequested) {
    mkdirSync(RESULTS_DIR, { recursive: true });
    rmSync(RESULTS_PATH, { force: true });
  }
  const exitCode = await runPromptfoo(extraArgs);
  if (helpRequested) {
    return exitCode;
  }
  const matrix = readMatrix();
  if (matrix) {
    process.stdout.write(`\n${matrix.text}`);
    if (exitCode === 0 && matrix.rowCount === 0) {
      process.stderr.write("[ai-review] eval: promptfoo returned no result rows\n");
      return 1;
    }
  } else if (exitCode === 0) {
    process.stderr.write("[ai-review] eval: results JSON was not written\n");
    return 1;
  }
  if (exitCode !== 0) {
    process.stderr.write(`[ai-review] eval: promptfoo exited with code ${exitCode}\n`);
  }
  return exitCode;
}

const exitCode = await main();
process.exitCode = exitCode;
