import { spawnSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";

export const LINT_EXTENSIONS = new Set([".ts", ".tsx", ".js", ".jsx", ".mjs", ".cjs", ".astro"]);
export const TEST_EXTENSIONS = new Set([".ts", ".tsx", ".js", ".jsx", ".mjs", ".cjs"]);

const PLAIN_OUTPUT_ENV = { NO_COLOR: "1", FORCE_COLOR: "0" };

function run(command, args, options) {
  return spawnSync(command, args, {
    encoding: "utf8",
    maxBuffer: 10 * 1024 * 1024,
    ...options,
  });
}

function git(root, args) {
  return run("git", ["-C", root, ...args], { env: { ...process.env, ...PLAIN_OUTPUT_ENV } });
}

function isRecord(value) {
  return value !== null && typeof value === "object" && !Array.isArray(value);
}

function parseJsonObject(text) {
  try {
    const parsed = JSON.parse(text);
    return isRecord(parsed) ? parsed : null;
  } catch {
    return null;
  }
}

export function readPayload() {
  let raw;
  try {
    raw = fs.readFileSync(0, "utf8");
  } catch {
    return {};
  }
  if (!raw.trim()) {
    return {};
  }
  return parseJsonObject(raw) ?? {};
}

export function payloadString(payload, key) {
  const value = payload[key];
  return typeof value === "string" && value.trim() !== "" ? value : null;
}

function toolInputs(payload) {
  const inputs = [];
  if (isRecord(payload.tool_input)) {
    inputs.push(payload.tool_input);
  }
  if (isRecord(payload.toolArgs)) {
    inputs.push(payload.toolArgs);
  } else if (typeof payload.toolArgs === "string") {
    const parsed = parseJsonObject(payload.toolArgs);
    if (parsed) {
      inputs.push(parsed);
    }
  }
  return inputs;
}

const PATCH_HEADER = /^\*\*\* (?:Update File|Add File|Move to):[ \t]*(.+)$/gm;

export function editedPaths(payload) {
  const paths = [];
  for (const input of toolInputs(payload)) {
    if (typeof input.command === "string") {
      for (const match of input.command.matchAll(PATCH_HEADER)) {
        const value = match[1].trim();
        if (value !== "") {
          paths.push(value);
        }
      }
    }
    for (const key of ["file_path", "filePath", "path"]) {
      const value = input[key];
      if (typeof value === "string" && value.trim() !== "") {
        paths.push(value.trim());
      }
    }
  }
  return paths;
}

function normalizeDir(dir) {
  try {
    return path.resolve(fs.realpathSync.native(dir));
  } catch {
    return path.resolve(dir);
  }
}

function comparable(dir) {
  const normalized = normalizeDir(dir);
  return process.platform === "win32" ? normalized.toLowerCase() : normalized;
}

export function gitToplevel(dir) {
  const result = git(dir, ["rev-parse", "--show-toplevel"]);
  if (result.status !== 0) {
    return null;
  }
  const value = (result.stdout ?? "").trim();
  return value === "" ? null : normalizeDir(value);
}

function gitCommonDir(root) {
  const result = git(root, ["rev-parse", "--path-format=absolute", "--git-common-dir"]);
  if (result.status !== 0) {
    return null;
  }
  const value = (result.stdout ?? "").trim();
  return value === "" ? null : comparable(value);
}

function toPosix(relative) {
  return relative.split(path.sep).join("/");
}

function isInside(root, absolute) {
  const relative = path.relative(root, absolute);
  return relative !== "" && !relative.startsWith("..") && !path.isAbsolute(relative);
}

export function collectEditedFiles(payload, extensions) {
  const rawPaths = editedPaths(payload);
  if (rawPaths.length === 0) {
    return [];
  }
  const cwd = payloadString(payload, "cwd") ?? process.cwd();

  const candidates = [];
  const seen = new Set();
  for (const raw of rawPaths) {
    const absolute = path.resolve(cwd, raw);
    let stat;
    try {
      stat = fs.statSync(absolute);
    } catch {
      continue;
    }
    if (!stat.isFile()) {
      continue;
    }
    if (!extensions.has(path.extname(absolute).toLowerCase())) {
      continue;
    }
    const dedupeKey = comparable(absolute);
    if (seen.has(dedupeKey)) {
      continue;
    }
    seen.add(dedupeKey);
    candidates.push(absolute);
  }
  if (candidates.length === 0) {
    return [];
  }

  const sessionRoot = gitToplevel(cwd);
  if (!sessionRoot) {
    return [];
  }

  let sessionRepo;
  const files = [];
  for (const absolute of candidates) {
    let fileRoot;
    if (isInside(sessionRoot, absolute)) {
      fileRoot = sessionRoot;
    } else {
      fileRoot = gitToplevel(path.dirname(absolute));
      if (!fileRoot) {
        continue;
      }
      sessionRepo ??= gitCommonDir(sessionRoot);
      if (!sessionRepo || gitCommonDir(fileRoot) !== sessionRepo) {
        continue;
      }
    }
    files.push({ root: fileRoot, absolute, relative: toPosix(path.relative(fileRoot, absolute)) });
  }
  return files;
}

export function groupByRoot(files) {
  const groups = new Map();
  for (const file of files) {
    const group = groups.get(file.root) ?? [];
    group.push(file);
    groups.set(file.root, group);
  }
  return groups;
}

export function runLocalCli(root, relativeBin, args, timeoutMs) {
  const binPath = path.join(root, ...relativeBin.split("/"));
  if (!fs.existsSync(binPath)) {
    return {
      ok: false,
      missing: true,
      output: `${relativeBin} not found in ${root}. Run "npm install" in that checkout.`,
    };
  }

  const result = spawnSync(process.execPath, [binPath, ...args], {
    cwd: root,
    encoding: "utf8",
    timeout: timeoutMs,
    env: { ...process.env, ...PLAIN_OUTPUT_ENV },
    stdio: ["ignore", "pipe", "pipe"],
    maxBuffer: 10 * 1024 * 1024,
  });
  const output = [result.stdout ?? "", result.stderr ?? ""].join("").trim();
  if (result.error) {
    return { ok: false, missing: false, output: output === "" ? result.error.message : output };
  }
  if (result.status !== 0) {
    return {
      ok: false,
      missing: false,
      output: output === "" ? `exited with code ${result.status ?? "unknown"} and no output` : output,
    };
  }
  return { ok: true, missing: false, output };
}

function gitNullSeparated(root, args) {
  const result = git(root, [...args, "-z"]);
  if (result.status !== 0) {
    return null;
  }
  return (result.stdout ?? "").split("\0").filter((entry) => entry !== "");
}

export function listChangedFiles(root) {
  const entries = gitNullSeparated(root, ["status", "--porcelain=v1", "-z", "--untracked-files=all", "--no-renames"]);
  const changed = new Set();
  for (const entry of entries ?? []) {
    if (entry.length > 3 && entry[2] === " ") {
      changed.add(entry.slice(3));
    }
  }
  return [...changed].sort();
}

export function writeJson(value) {
  process.stdout.write(`${JSON.stringify(value)}\n`);
}
