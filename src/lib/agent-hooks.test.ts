import { spawn, spawnSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { afterAll, describe, expect, it } from "vitest";

const REPO_ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../..");
const HOOKS_DIR = path.join(REPO_ROOT, ".codex", "hooks");
const HOOKS_CONFIG_PATH = path.join(REPO_ROOT, ".codex", "hooks.json");

const tempDirs: string[] = [];

afterAll(() => {
  for (const dir of tempDirs) {
    fs.rmSync(dir, { recursive: true, force: true, maxRetries: 5, retryDelay: 100 });
  }
});

interface HookResult {
  status: number | null;
  stdout: string;
  stderr: string;
}

interface RunOptions {
  cwd?: string;
  env?: Record<string, string | undefined>;
}

function sanitizedEnv(base: Record<string, string | undefined> = process.env): Record<string, string | undefined> {
  const env: Record<string, string | undefined> = { ...base };
  delete env.GIT_DIR;
  delete env.GIT_INDEX_FILE;
  delete env.GIT_WORK_TREE;
  delete env.GIT_COMMON_DIR;
  delete env.GIT_PREFIX;
  return env;
}

interface ProcessOptions {
  cwd: string;
  input: string;
  env: Record<string, string | undefined>;
  windowsVerbatimArguments?: boolean;
}

function runProcess(command: string, args: string[], options: ProcessOptions): Promise<HookResult> {
  return new Promise((resolve, reject) => {
    const child = spawn(command, args, {
      cwd: options.cwd,
      env: options.env,
      windowsVerbatimArguments: options.windowsVerbatimArguments,
    });
    child.stdout.setEncoding("utf8");
    child.stderr.setEncoding("utf8");
    let stdout = "";
    let stderr = "";
    child.stdout.on("data", (chunk: string) => {
      stdout += chunk;
    });
    child.stderr.on("data", (chunk: string) => {
      stderr += chunk;
    });
    child.on("error", (error) => {
      reject(error);
    });
    child.on("close", (status) => {
      resolve({ status, stdout, stderr });
    });
    child.stdin.end(options.input);
  });
}

function runHookScript(scriptName: string, payload: unknown, options: RunOptions = {}): Promise<HookResult> {
  const input = typeof payload === "string" ? payload : JSON.stringify(payload);
  return runProcess(process.execPath, [path.join(HOOKS_DIR, scriptName)], {
    cwd: options.cwd ?? REPO_ROOT,
    input,
    env: sanitizedEnv({ ...process.env, ...options.env }),
  });
}

function makeTempDir(prefix: string): string {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), prefix));
  tempDirs.push(dir);
  return dir;
}

function git(root: string, args: string[]): string {
  const result = spawnSync("git", ["-C", root, ...args], { encoding: "utf8", env: sanitizedEnv() });
  if (result.status !== 0) {
    throw new Error(`git ${args.join(" ")} failed: ${result.stderr}`);
  }
  return result.stdout;
}

function commitAll(root: string, message: string): void {
  git(root, ["-c", "user.name=Hook Test", "-c", "user.email=hook@example.com", "commit", "-q", "-m", message]);
}

function writeFile(filePath: string, content: string): void {
  fs.mkdirSync(path.dirname(filePath), { recursive: true });
  fs.writeFileSync(filePath, content, "utf8");
}

const FAKE_ESLINT_SOURCE = `import fs from "node:fs";

const logFile = process.env.FAKE_TOOLS_LOG;
if (logFile) {
  fs.appendFileSync(logFile, "eslint " + process.argv.slice(2).join(" ") + "\\n");
}
const files = process.argv.slice(2).filter((arg) => !arg.startsWith("-"));
let failed = false;
for (const file of files) {
  let content = "";
  try {
    content = fs.readFileSync(file, "utf8");
  } catch {
    continue;
  }
  if (content.includes("const unusedVariable")) {
    console.error(file + ":1:7 error 'unusedVariable' is assigned a value but never used  no-unused-vars");
    failed = true;
  }
}
process.exit(failed ? 1 : 0);
`;

const FAKE_VITEST_SOURCE = `import fs from "node:fs";
import path from "node:path";

const args = process.argv.slice(2);
const logFile = process.env.FAKE_TOOLS_LOG;
if (logFile) {
  fs.appendFileSync(logFile, "vitest " + args.join(" ") + "\\n");
}
const files = [];
if (args[0] === "related") {
  for (const arg of args.slice(1)) {
    if (!arg.startsWith("--")) {
      files.push(arg);
    }
  }
} else {
  const walk = (dir) => {
    if (!fs.existsSync(dir)) {
      return;
    }
    for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
      const full = path.join(dir, entry.name);
      if (entry.isDirectory()) {
        walk(full);
      } else if (full.endsWith(".test.ts")) {
        files.push(full);
      }
    }
  };
  walk("src");
}
let failed = false;
for (const file of files) {
  let content = "";
  try {
    content = fs.readFileSync(file, "utf8");
  } catch {
    continue;
  }
  if (content.includes("expect(true).toBe(false)")) {
    console.error("FAIL " + file + " > behavioral test fails");
    failed = true;
  }
}
process.exit(failed ? 1 : 0);
`;

const FAKE_ASTRO_SOURCE = `import fs from "node:fs";
import path from "node:path";

const logFile = process.env.FAKE_TOOLS_LOG;
if (logFile) {
  fs.appendFileSync(logFile, "astro " + process.argv.slice(2).join(" ") + "\\n");
}
const files = [];
const walk = (dir) => {
  if (!fs.existsSync(dir)) {
    return;
  }
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      walk(full);
    } else if (full.endsWith(".ts") || full.endsWith(".tsx") || full.endsWith(".astro")) {
      files.push(full);
    }
  }
};
walk("src");
let failed = false;
for (const file of files) {
  const content = fs.readFileSync(file, "utf8");
  if (content.includes('const typeError: number = "nope"')) {
    console.error(file + ":1:7 error TS2322: Type 'string' is not assignable to type 'number'.");
    failed = true;
  }
}
process.exit(failed ? 1 : 0);
`;

const CLEAN_CODE_SOURCE = "export const value = 1;\n";
const BROKEN_LINT_SOURCE = "export const value = 1;\nconst unusedVariable = 2;\n";
const CLEAN_TEST_SOURCE = "export const ok = true;\n";
const BROKEN_TEST_SOURCE = "export const broken = true;\nexpect(true).toBe(false);\n";
const BROKEN_TYPE_SOURCE = 'export const value: number = 1;\nconst typeError: number = "nope";\n';

interface RepoOptions {
  withTools?: boolean;
  withHooks?: boolean;
}

function writeStubTools(root: string): void {
  writeFile(path.join(root, "node_modules", "eslint", "bin", "eslint.js"), FAKE_ESLINT_SOURCE);
  writeFile(path.join(root, "node_modules", "vitest", "vitest.mjs"), FAKE_VITEST_SOURCE);
  writeFile(path.join(root, "node_modules", "astro", "bin", "astro.mjs"), FAKE_ASTRO_SOURCE);
}

const templateRepos = new Map<string, string>();

function buildTemplateRepo(options: RepoOptions): string {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), "warsztatex-hooks-template-"));
  tempDirs.push(root);
  writeFile(path.join(root, ".gitignore"), "node_modules/\n");
  writeFile(path.join(root, "README.md"), "# Hook fixture\n");
  writeFile(path.join(root, "src", "lib", "clean.ts"), CLEAN_CODE_SOURCE);
  writeFile(path.join(root, "src", "lib", "clean.test.ts"), CLEAN_TEST_SOURCE);
  if (options.withTools !== false) {
    writeStubTools(root);
  }
  if (options.withHooks === true) {
    fs.cpSync(path.join(REPO_ROOT, ".codex"), path.join(root, ".codex"), { recursive: true });
  }
  git(root, ["init", "-q"]);
  git(root, ["add", "."]);
  commitAll(root, "init");
  return root;
}

function createRepo(options: RepoOptions = {}): string {
  const key = `${options.withTools !== false ? "tools" : "no-tools"}:${options.withHooks === true ? "hooks" : "plain"}`;
  let template = templateRepos.get(key);
  if (!template) {
    template = buildTemplateRepo(options);
    templateRepos.set(key, template);
  }
  const root = fs.mkdtempSync(path.join(os.tmpdir(), "warsztatex-hooks-"));
  tempDirs.push(root);
  fs.rmSync(root, { recursive: true, force: true });
  fs.cpSync(template, root, { recursive: true });
  return root;
}

type PatchAction = "Update File" | "Add File" | "Move to";

interface PatchEdit {
  action?: PatchAction;
  filePath: string;
}

function patchPayload(cwd: string, edits: PatchEdit[]): Record<string, unknown> {
  const headers = edits.map((edit) => `*** ${edit.action ?? "Update File"}: ${edit.filePath}`);
  const command = ["*** Begin Patch", ...headers, "*** End Patch"].join("\n");
  return {
    hook_event_name: "PostToolUse",
    tool_name: "apply_patch",
    cwd,
    tool_input: { command },
  };
}

function logFileEnv(): { logFile: string; env: Record<string, string> } {
  const logFile = path.join(makeTempDir("warsztatex-hooks-log-"), "tools.log");
  return { logFile, env: { FAKE_TOOLS_LOG: logFile } };
}

interface HookHandler {
  type: string;
  command: string;
  commandWindows?: string;
  timeout?: number;
  statusMessage?: string;
}

interface HookGroup {
  matcher?: string;
  hooks: HookHandler[];
}

interface HooksConfig {
  hooks: Partial<Record<string, HookGroup[]>>;
}

function readHooksConfig(): HooksConfig {
  const raw: unknown = JSON.parse(fs.readFileSync(HOOKS_CONFIG_PATH, "utf8"));
  return raw as HooksConfig;
}

function handlersFor(config: HooksConfig, event: string): HookHandler[] {
  const groups = config.hooks[event];
  if (!groups) {
    throw new Error(`No hook groups configured for ${event}`);
  }
  return groups.flatMap((group) => group.hooks);
}

function handlerFor(handlers: HookHandler[], scriptName: string): HookHandler {
  const match = handlers.find((handler) => handler.command.includes(scriptName));
  if (!match) {
    throw new Error(`No configured hook handler for ${scriptName}`);
  }
  return match;
}

function runConfiguredCommand(
  command: string,
  payload: unknown,
  cwd: string,
  extraEnv: RunOptions["env"] = {},
): Promise<HookResult> {
  const input = JSON.stringify(payload);
  const env = sanitizedEnv({
    ...process.env,
    CLAUDE_PROJECT_DIR: path.join(os.tmpdir(), "nonexistent-project-dir"),
    CURSOR_PROJECT_DIR: path.join(os.tmpdir(), "nonexistent-project-dir"),
    ...extraEnv,
  });
  if (process.platform === "win32") {
    return runProcess(process.env.ComSpec ?? "cmd.exe", ["/d", "/s", "/c", command], {
      cwd,
      input,
      env,
      windowsVerbatimArguments: true,
    });
  }
  return runProcess("sh", ["-c", command], { cwd, input, env });
}

describe("per-edit lint hook (lint-edited-file.mjs)", () => {
  it("reports lint errors from the edited file on stderr with exit 2", async () => {
    const repo = createRepo();
    writeFile(path.join(repo, "src", "lib", "broken.ts"), BROKEN_LINT_SOURCE);
    const result = await runHookScript("lint-edited-file.mjs", patchPayload(repo, [{ filePath: "src/lib/broken.ts" }]));

    expect(result.status).toBe(2);
    expect(result.stdout).toBe("");
    expect(result.stderr).toContain("ESLint reported errors in src/lib/broken.ts");
    expect(result.stderr).toContain("unusedVariable");
  });

  it("accepts a clean edited file", async () => {
    const repo = createRepo();
    writeFile(path.join(repo, "src", "lib", "clean2.ts"), CLEAN_CODE_SOURCE);
    const result = await runHookScript("lint-edited-file.mjs", patchPayload(repo, [{ filePath: "src/lib/clean2.ts" }]));

    expect(result.status).toBe(0);
    expect(result.stdout).toBe("");
    expect(result.stderr).toBe("");
  });

  it("skips files outside the lint extensions without running the linter", async () => {
    const repo = createRepo();
    const { logFile, env } = logFileEnv();
    const result = await runHookScript("lint-edited-file.mjs", patchPayload(repo, [{ filePath: "README.md" }]), {
      env,
    });

    expect(result.status).toBe(0);
    expect(result.stderr).toBe("");
    expect(fs.existsSync(logFile)).toBe(false);
  });

  it("skips a path that does not exist", async () => {
    const repo = createRepo();
    const result = await runHookScript(
      "lint-edited-file.mjs",
      patchPayload(repo, [{ filePath: "src/lib/missing.ts" }]),
    );

    expect(result.status).toBe(0);
    expect(result.stderr).toBe("");
  });

  it("tolerates empty, non-JSON and pathless payloads", async () => {
    const repo = createRepo();
    const payloads: unknown[] = [{}, "not json", { cwd: repo, tool_input: { command: "echo hi" } }];

    for (const payload of payloads) {
      const result = await runHookScript("lint-edited-file.mjs", payload);
      expect(result.status).toBe(0);
      expect(result.stderr).toBe("");
    }
  });

  it("checks every file of a multi-file patch and names the broken one", async () => {
    const repo = createRepo();
    const { logFile, env } = logFileEnv();
    writeFile(path.join(repo, "src", "lib", "first.ts"), CLEAN_CODE_SOURCE);
    writeFile(path.join(repo, "src", "lib", "second.ts"), BROKEN_LINT_SOURCE);
    const result = await runHookScript(
      "lint-edited-file.mjs",
      patchPayload(repo, [{ filePath: "src/lib/first.ts" }, { filePath: "src/lib/second.ts" }]),
      { env },
    );

    expect(result.status).toBe(2);
    expect(result.stderr).toContain("ESLint reported errors in src/lib/first.ts, src/lib/second.ts");
    const log = fs.readFileSync(logFile, "utf8");
    expect(log).toContain("src/lib/first.ts");
    expect(log).toContain("src/lib/second.ts");
  });

  it("follows a Move to rename onto the destination file", async () => {
    const repo = createRepo();
    writeFile(path.join(repo, "src", "lib", "renamed.ts"), BROKEN_LINT_SOURCE);
    const result = await runHookScript(
      "lint-edited-file.mjs",
      patchPayload(repo, [
        { action: "Update File", filePath: "src/lib/old.ts" },
        { action: "Move to", filePath: "src/lib/renamed.ts" },
      ]),
    );

    expect(result.status).toBe(2);
    expect(result.stderr).toContain("src/lib/renamed.ts");
  });

  it("resolves relative paths against payload cwd and skips files from another repository", async () => {
    const sessionRepo = createRepo();
    writeFile(path.join(sessionRepo, "src", "lib", "broken.ts"), BROKEN_LINT_SOURCE);
    const unrelatedCwd = makeTempDir("warsztatex-hooks-cwd-");
    const relative = await runHookScript(
      "lint-edited-file.mjs",
      patchPayload(sessionRepo, [{ filePath: "src/lib/broken.ts" }]),
      { cwd: unrelatedCwd },
    );
    expect(relative.status).toBe(2);
    expect(relative.stderr).toContain("src/lib/broken.ts");

    const otherRepo = createRepo();
    writeFile(path.join(otherRepo, "src", "lib", "foreign.ts"), BROKEN_LINT_SOURCE);
    const foreign = await runHookScript(
      "lint-edited-file.mjs",
      patchPayload(sessionRepo, [{ filePath: path.join(otherRepo, "src", "lib", "foreign.ts") }]),
    );
    expect(foreign.status).toBe(0);
    expect(foreign.stderr).toBe("");
  });

  it("lints paths relative to a payload cwd inside a subdirectory", async () => {
    const repo = createRepo();
    const subdir = path.join(repo, "packages", "sub");
    writeFile(path.join(subdir, "src", "lib", "broken.ts"), BROKEN_LINT_SOURCE);
    const result = await runHookScript(
      "lint-edited-file.mjs",
      patchPayload(subdir, [{ filePath: "src/lib/broken.ts" }]),
    );

    expect(result.status).toBe(2);
    expect(result.stderr).toContain("packages/sub/src/lib/broken.ts");
  });

  it("fails visibly when ESLint is not installed in the checkout", async () => {
    const repo = createRepo({ withTools: false });
    writeFile(path.join(repo, "src", "lib", "broken.ts"), BROKEN_LINT_SOURCE);
    const result = await runHookScript("lint-edited-file.mjs", patchPayload(repo, [{ filePath: "src/lib/broken.ts" }]));

    expect(result.status).toBe(2);
    expect(result.stderr).toContain("ESLint could not run");
    expect(result.stderr).toContain("node_modules/eslint/bin/eslint.js not found");
  });
});

describe("per-edit related-tests hook (related-tests.mjs)", () => {
  it("reports a behavioral test failure in the edited test with exit 2", async () => {
    const repo = createRepo();
    writeFile(path.join(repo, "src", "lib", "broken.test.ts"), BROKEN_TEST_SOURCE);
    const result = await runHookScript(
      "related-tests.mjs",
      patchPayload(repo, [{ filePath: "src/lib/broken.test.ts" }]),
    );

    expect(result.status).toBe(2);
    expect(result.stdout).toBe("");
    expect(result.stderr).toContain("Tests related to src/lib/broken.test.ts fail");
    expect(result.stderr).toContain("FAIL");
  });

  it("accepts a clean edited test", async () => {
    const repo = createRepo();
    writeFile(path.join(repo, "src", "lib", "ok.test.ts"), CLEAN_TEST_SOURCE);
    const result = await runHookScript("related-tests.mjs", patchPayload(repo, [{ filePath: "src/lib/ok.test.ts" }]));

    expect(result.status).toBe(0);
    expect(result.stderr).toBe("");
  });

  it("ignores non-code files, missing files and empty payloads without running Vitest", async () => {
    const repo = createRepo();
    const { logFile, env } = logFileEnv();
    const readme = await runHookScript("related-tests.mjs", patchPayload(repo, [{ filePath: "README.md" }]), { env });
    const missing = await runHookScript("related-tests.mjs", patchPayload(repo, [{ filePath: "src/lib/missing.ts" }]), {
      env,
    });
    const empty = await runHookScript("related-tests.mjs", {}, { env });
    const invalid = await runHookScript("related-tests.mjs", "not json", { env });

    for (const result of [readme, missing, empty, invalid]) {
      expect(result.status).toBe(0);
      expect(result.stderr).toBe("");
    }
    expect(fs.existsSync(logFile)).toBe(false);
  });

  it("checks every file of a multi-file patch", async () => {
    const repo = createRepo();
    writeFile(path.join(repo, "src", "lib", "ok.test.ts"), CLEAN_TEST_SOURCE);
    writeFile(path.join(repo, "src", "lib", "broken.test.ts"), BROKEN_TEST_SOURCE);
    const result = await runHookScript(
      "related-tests.mjs",
      patchPayload(repo, [{ filePath: "src/lib/ok.test.ts" }, { filePath: "src/lib/broken.test.ts" }]),
    );

    expect(result.status).toBe(2);
    expect(result.stderr).toContain("src/lib/ok.test.ts, src/lib/broken.test.ts");
  });

  it("resolves relative paths against payload cwd and skips another repository", async () => {
    const sessionRepo = createRepo();
    writeFile(path.join(sessionRepo, "src", "lib", "broken.test.ts"), BROKEN_TEST_SOURCE);
    const unrelatedCwd = makeTempDir("warsztatex-hooks-cwd-");
    const relative = await runHookScript(
      "related-tests.mjs",
      patchPayload(sessionRepo, [{ filePath: "src/lib/broken.test.ts" }]),
      { cwd: unrelatedCwd },
    );
    expect(relative.status).toBe(2);

    const otherRepo = createRepo();
    writeFile(path.join(otherRepo, "src", "lib", "foreign.test.ts"), BROKEN_TEST_SOURCE);
    const foreign = await runHookScript(
      "related-tests.mjs",
      patchPayload(sessionRepo, [{ filePath: path.join(otherRepo, "src", "lib", "foreign.test.ts") }]),
    );
    expect(foreign.status).toBe(0);
    expect(foreign.stderr).toBe("");
  });

  it("fails visibly when Vitest is not installed in the checkout", async () => {
    const repo = createRepo({ withTools: false });
    writeFile(path.join(repo, "src", "lib", "broken.test.ts"), BROKEN_TEST_SOURCE);
    const result = await runHookScript(
      "related-tests.mjs",
      patchPayload(repo, [{ filePath: "src/lib/broken.test.ts" }]),
    );

    expect(result.status).toBe(2);
    expect(result.stderr).toContain("Vitest could not run");
    expect(result.stderr).toContain("node_modules/vitest/vitest.mjs not found");
  });
});

describe("end-of-turn hook (end-of-turn.mjs)", () => {
  it("does nothing when the tree has no changes", async () => {
    const repo = createRepo();
    const { logFile, env } = logFileEnv();
    const result = await runHookScript("end-of-turn.mjs", { stop_hook_active: false, cwd: repo }, { env });

    expect(result.status).toBe(0);
    expect(result.stdout.trim()).toBe("{}");
    expect(result.stderr).toBe("");
    expect(fs.existsSync(logFile)).toBe(false);
  });

  it("catches a lint error written without the per-edit hook (untracked file)", async () => {
    const repo = createRepo();
    writeFile(path.join(repo, "src", "lib", "broken.ts"), BROKEN_LINT_SOURCE);
    const result = await runHookScript("end-of-turn.mjs", { stop_hook_active: false, cwd: repo });

    expect(result.status).toBe(2);
    expect(result.stderr).toContain("ESLint errors in changed files");
    expect(result.stderr).toContain("src/lib/broken.ts");
    expect(result.stderr).toContain("unusedVariable");
  });

  it("catches a lint error in a modified tracked file", async () => {
    const repo = createRepo();
    writeFile(path.join(repo, "src", "lib", "clean.ts"), BROKEN_LINT_SOURCE);
    const result = await runHookScript("end-of-turn.mjs", { stop_hook_active: false, cwd: repo });

    expect(result.status).toBe(2);
    expect(result.stderr).toContain("ESLint errors in changed files");
    expect(result.stderr).toContain("src/lib/clean.ts");
  });

  it("reports lint, test and typecheck failures in one message", async () => {
    const repo = createRepo();
    writeFile(path.join(repo, "src", "lib", "broken.ts"), BROKEN_LINT_SOURCE);
    writeFile(path.join(repo, "src", "lib", "broken.test.ts"), BROKEN_TEST_SOURCE);
    writeFile(path.join(repo, "src", "lib", "typed.ts"), BROKEN_TYPE_SOURCE);
    const result = await runHookScript("end-of-turn.mjs", { stop_hook_active: false, cwd: repo });

    expect(result.status).toBe(2);
    expect(result.stderr).toContain("ESLint errors in changed files");
    expect(result.stderr).toContain("src/lib/broken.ts");
    expect(result.stderr).toContain("unusedVariable");
    expect(result.stderr).toContain("Unit tests fail");
    expect(result.stderr).toContain("broken.test.ts");
    expect(result.stderr).toContain("Typecheck fails");
    expect(result.stderr).toContain("typed.ts");
  });

  it("lets the agent finish when stop_hook_active is true even if errors remain", async () => {
    const repo = createRepo();
    writeFile(path.join(repo, "src", "lib", "broken.ts"), BROKEN_LINT_SOURCE);
    const result = await runHookScript("end-of-turn.mjs", { stop_hook_active: true, cwd: repo });

    expect(result.status).toBe(0);
    expect(result.stdout.trim()).toBe("{}");
    expect(result.stderr).toBe("");
  });

  it("fails visibly when linter, test runner or typechecker is missing", async () => {
    const repo = createRepo({ withTools: false });
    writeFile(path.join(repo, "src", "lib", "clean.ts"), "export const changedValue = 2;\n");
    const result = await runHookScript("end-of-turn.mjs", { stop_hook_active: false, cwd: repo });

    expect(result.status).toBe(2);
    expect(result.stderr).toContain("ESLint could not run");
    expect(result.stderr).toContain("Vitest could not run");
    expect(result.stderr).toContain("Typecheck could not run");
    expect(result.stderr).toContain("node_modules/eslint/bin/eslint.js not found");
    expect(result.stderr).toContain("node_modules/vitest/vitest.mjs not found");
    expect(result.stderr).toContain("node_modules/astro/bin/astro.mjs not found");
  });

  it("tolerates empty, non-JSON and pathless payloads in a clean checkout", async () => {
    const repo = createRepo();
    const payloads: unknown[] = [{}, "", "not json", { tool_input: {} }];

    for (const payload of payloads) {
      const result = await runHookScript("end-of-turn.mjs", payload, { cwd: repo });
      expect(result.status).toBe(0);
      expect(result.stdout.trim()).toBe("{}");
      expect(result.stderr).toBe("");
    }
  }, 20_000);

  it("reports a visible note when the cwd is not a git checkout", async () => {
    const nonGit = makeTempDir("warsztatex-hooks-nongit-");
    const result = await runHookScript("end-of-turn.mjs", { stop_hook_active: false, cwd: nonGit });

    expect(result.status).toBe(0);
    expect(result.stdout).toContain("no git checkout");
    expect(result.stderr).toBe("");
  });

  it("finds the repository root from a subdirectory cwd", async () => {
    const repo = createRepo();
    const subdir = path.join(repo, "packages", "sub");
    writeFile(path.join(subdir, "src", "lib", "broken.ts"), BROKEN_LINT_SOURCE);
    const result = await runHookScript("end-of-turn.mjs", { stop_hook_active: false, cwd: subdir });

    expect(result.status).toBe(2);
    expect(result.stderr).toContain("packages/sub/src/lib/broken.ts");
  });

  it("sweeps a sibling worktree when the session runs in it", async () => {
    const repo = createRepo();
    const worktreeParent = makeTempDir("warsztatex-hooks-wt-");
    const worktree = path.join(worktreeParent, "worktree");
    git(repo, ["worktree", "add", "-q", "-b", "hook-worktree", worktree]);
    writeStubTools(worktree);
    writeFile(path.join(worktree, "src", "lib", "broken.ts"), BROKEN_LINT_SOURCE);
    const result = await runHookScript("end-of-turn.mjs", { stop_hook_active: false, cwd: worktree });

    expect(result.status).toBe(2);
    expect(result.stderr).toContain("ESLint errors in changed files");
    expect(result.stderr).toContain("src/lib/broken.ts");
  }, 20_000);
});

describe("configured commands (.codex/hooks.json)", () => {
  it("registers the expected handlers, events and timeouts in seconds", () => {
    const config = readHooksConfig();
    const postGroups = config.hooks.PostToolUse ?? [];
    const postHandlers = handlersFor(config, "PostToolUse");
    const stopHandlers = handlersFor(config, "Stop");

    expect(postGroups.map((group) => group.matcher)).toEqual(["apply_patch"]);
    expect(postHandlers).toHaveLength(2);
    expect(stopHandlers).toHaveLength(1);
    expect(handlerFor(postHandlers, "lint-edited-file.mjs").timeout).toBe(30);
    expect(handlerFor(postHandlers, "related-tests.mjs").timeout).toBe(60);
    expect(handlerFor(stopHandlers, "end-of-turn.mjs").timeout).toBe(120);

    for (const handler of [...postHandlers, ...stopHandlers]) {
      expect(handler.type).toBe("command");
      expect(handler.command).toContain("git rev-parse --show-toplevel");
      expect(handler.commandWindows).toContain("git rev-parse --show-toplevel");
    }
  });

  it("runs every configured handler from a worktree with a bogus project-dir env", async () => {
    const repo = createRepo({ withHooks: true });
    const worktreeParent = makeTempDir("warsztatex-hooks-wt-");
    const worktree = path.join(worktreeParent, "worktree");
    git(repo, ["worktree", "add", "-q", "-b", "configured-hooks", worktree]);
    writeStubTools(worktree);
    writeFile(path.join(worktree, "src", "lib", "broken.ts"), BROKEN_LINT_SOURCE);
    writeFile(path.join(worktree, "src", "lib", "broken.test.ts"), BROKEN_TEST_SOURCE);

    const config = readHooksConfig();
    const postHandlers = handlersFor(config, "PostToolUse");
    const stopHandlers = handlersFor(config, "Stop");

    const cases: { scriptName: string; payload: unknown; expected: string }[] = [
      {
        scriptName: "lint-edited-file.mjs",
        payload: patchPayload(worktree, [{ filePath: "src/lib/broken.ts" }]),
        expected: "ESLint reported errors in src/lib/broken.ts",
      },
      {
        scriptName: "related-tests.mjs",
        payload: patchPayload(worktree, [{ filePath: "src/lib/broken.test.ts" }]),
        expected: "Tests related to src/lib/broken.test.ts fail",
      },
      {
        scriptName: "end-of-turn.mjs",
        payload: { hook_event_name: "Stop", stop_hook_active: false, cwd: worktree },
        expected: "ESLint errors in changed files",
      },
    ];

    for (const testCase of cases) {
      const handlers = testCase.scriptName === "end-of-turn.mjs" ? stopHandlers : postHandlers;
      const handler = handlerFor(handlers, testCase.scriptName);
      const command = process.platform === "win32" ? handler.commandWindows : handler.command;
      expect(command).toBeTruthy();
      if (!command) {
        throw new Error(`Missing command for ${testCase.scriptName}`);
      }
      const result = await runConfiguredCommand(command, testCase.payload, worktree);
      expect(result.status).toBe(2);
      expect(result.stderr).toContain(testCase.expected);
    }
  }, 40_000);

  it("checks the session checkout, not the checkout named by a project-dir variable", async () => {
    const sessionRepo = createRepo({ withHooks: true });
    const otherRepo = createRepo();
    writeFile(path.join(otherRepo, "src", "lib", "broken.ts"), BROKEN_LINT_SOURCE);
    writeFile(path.join(otherRepo, "src", "lib", "broken.test.ts"), BROKEN_TEST_SOURCE);

    const config = readHooksConfig();
    const stopHandlers = handlersFor(config, "Stop");
    const stopHandler = handlerFor(stopHandlers, "end-of-turn.mjs");
    const command = process.platform === "win32" ? stopHandler.commandWindows : stopHandler.command;
    if (!command) {
      throw new Error("Configured handler is missing a command");
    }
    const result = await runConfiguredCommand(
      command,
      { hook_event_name: "Stop", stop_hook_active: false, cwd: sessionRepo },
      sessionRepo,
      { CLAUDE_PROJECT_DIR: otherRepo, CURSOR_PROJECT_DIR: otherRepo },
    );

    expect(result.status).toBe(0);
    expect(result.stderr).toBe("");
  }, 20_000);
});

const STAGED_TESTS_SCRIPT = path.join(REPO_ROOT, "scripts", "staged-tests.mjs");

function runStagedTests(cwd: string, extraEnv: RunOptions["env"] = {}): Promise<HookResult> {
  return runProcess(process.execPath, [STAGED_TESTS_SCRIPT], {
    cwd,
    input: "",
    env: sanitizedEnv({ ...process.env, ...extraEnv }),
  });
}

describe("staged tests script (scripts/staged-tests.mjs)", () => {
  it("runs vitest related only on staged code files and blocks on a failing staged test", async () => {
    const repo = createRepo();
    const { logFile, env } = logFileEnv();
    writeFile(path.join(repo, "src", "lib", "broken.test.ts"), BROKEN_TEST_SOURCE);
    git(repo, ["add", "src/lib/broken.test.ts"]);
    const result = await runStagedTests(repo, env);

    expect(result.status).toBe(1);
    expect(result.stderr).toContain("FAIL");
    expect(fs.readFileSync(logFile, "utf8")).toContain("vitest related src/lib/broken.test.ts --run");
  }, 20_000);

  it("passes clean staged files and ignores unstaged and non-code changes", async () => {
    const repo = createRepo();
    const { logFile, env } = logFileEnv();
    writeFile(path.join(repo, "src", "lib", "staged.ts"), CLEAN_CODE_SOURCE);
    writeFile(path.join(repo, "src", "lib", "unstaged.test.ts"), BROKEN_TEST_SOURCE);
    writeFile(path.join(repo, "README.md"), "# changed\n");
    git(repo, ["add", "src/lib/staged.ts", "README.md"]);
    const result = await runStagedTests(repo, env);

    expect(result.status).toBe(0);
    const log = fs.readFileSync(logFile, "utf8");
    expect(log).toContain("vitest related src/lib/staged.ts --run");
    expect(log).not.toContain("README.md");
    expect(log).not.toContain("unstaged.test.ts");
  }, 20_000);

  it("exits 0 without running vitest when no testable files are staged", async () => {
    const repo = createRepo();
    const { logFile, env } = logFileEnv();
    writeFile(path.join(repo, "README.md"), "# changed\n");
    git(repo, ["add", "README.md"]);
    const result = await runStagedTests(repo, env);

    expect(result.status).toBe(0);
    expect(fs.existsSync(logFile)).toBe(false);
  }, 20_000);

  it("fails visibly when Vitest is not installed", async () => {
    const repo = createRepo({ withTools: false });
    writeFile(path.join(repo, "src", "lib", "staged.ts"), CLEAN_CODE_SOURCE);
    git(repo, ["add", "src/lib/staged.ts"]);
    const result = await runStagedTests(repo);

    expect(result.status).toBe(1);
    expect(result.stderr).toContain("Vitest not found");
  }, 20_000);
});
