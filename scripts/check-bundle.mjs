import { closeSync, openSync, readFileSync, readSync, readdirSync, statSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const ROOT_LABEL = "dist/client";
const ROOT_DIR = fileURLToPath(new URL("../dist/client", import.meta.url));

const TEXT_EXTENSIONS = new Set([
  ".js",
  ".mjs",
  ".cjs",
  ".css",
  ".html",
  ".htm",
  ".json",
  ".txt",
  ".xml",
  ".svg",
  ".webmanifest",
  ".map",
]);
const TEXT_FILE_NAMES = new Set(["_headers", "_redirects", ".assetsignore"]);

const RULES = [
  { label: "secret-name:GEMINI_API_KEY", pattern: /\bGEMINI_API_KEY\b/ },
  { label: "secret-name:GROQ_API_KEY", pattern: /\bGROQ_API_KEY\b/ },
  { label: "secret-name:SUPABASE_URL", pattern: /\bSUPABASE_URL\b/ },
  { label: "secret-name:SUPABASE_KEY", pattern: /\bSUPABASE_KEY\b/ },
  { label: "placeholder:ci-placeholder", pattern: /ci-placeholder/ },
  { label: "server-marker:astro:env/server", pattern: /astro:env\/server(?![A-Za-z0-9_-])/ },
  { label: "server-module:/lib/ai/env", pattern: /\/lib\/ai\/env(?![A-Za-z0-9_-])/ },
  { label: "server-module:/lib/ai/gemini", pattern: /\/lib\/ai\/gemini(?![A-Za-z0-9_-])/ },
  { label: "server-module:/lib/ai/groq", pattern: /\/lib\/ai\/groq(?![A-Za-z0-9_-])/ },
  { label: "server-module:/lib/ai/search", pattern: /\/lib\/ai\/search(?![A-Za-z0-9_-])/ },
  { label: "server-module:/lib/ai/account-data", pattern: /\/lib\/ai\/account-data(?![A-Za-z0-9_-])/ },
  { label: "server-module:/lib/supabase", pattern: /\/lib\/supabase(?![A-Za-z0-9_-])/ },
];

function fail(message) {
  console.error(message);
  process.exit(1);
}

function errorCode(error) {
  if (typeof error === "object" && error !== null && "code" in error && typeof error.code === "string") {
    return error.code;
  }
  return "unknown";
}

function isTextAsset(fileName) {
  if (TEXT_FILE_NAMES.has(fileName)) {
    return true;
  }
  return TEXT_EXTENSIONS.has(path.extname(fileName).toLowerCase());
}

function isBinaryFile(filePath) {
  const fd = openSync(filePath, "r");
  try {
    const sample = new Uint8Array(8192);
    const bytesRead = readSync(fd, sample, 0, sample.length, 0);
    return sample.subarray(0, bytesRead).includes(0);
  } finally {
    closeSync(fd);
  }
}

function toPosix(relativePath) {
  return relativePath.split(path.sep).join("/");
}

function scanFile(fullPath, findings, counts) {
  const fileName = path.basename(fullPath);
  if (!isTextAsset(fileName)) {
    if (isBinaryFile(fullPath)) {
      counts.binary += 1;
    } else {
      counts.other += 1;
    }
    return;
  }

  const content = readFileSync(fullPath, "utf8");
  counts.scanned += 1;
  const normalized = content.replace(/[\\/]+/g, "/");
  const relativePath = toPosix(path.relative(ROOT_DIR, fullPath));

  for (const rule of RULES) {
    if (!rule.pattern.test(normalized)) {
      continue;
    }
    findings.set(`${relativePath}\u0000${rule.label}`, { file: relativePath, label: rule.label });
  }
}

function walk(directory, findings, counts) {
  const entries = readdirSync(directory, { withFileTypes: true });
  for (const entry of entries) {
    const fullPath = path.join(directory, entry.name);
    if (entry.isDirectory()) {
      walk(fullPath, findings, counts);
    } else if (entry.isFile()) {
      scanFile(fullPath, findings, counts);
    }
  }
}

function main() {
  let rootStats;
  try {
    rootStats = statSync(ROOT_DIR);
  } catch {
    fail(`Bundle check failed: ${ROOT_LABEL} not found. Run npm run build first.`);
  }
  if (!rootStats.isDirectory()) {
    fail(`Bundle check failed: ${ROOT_LABEL} is not a directory.`);
  }

  const findings = new Map();
  const counts = { scanned: 0, binary: 0, other: 0 };
  walk(ROOT_DIR, findings, counts);

  if (counts.scanned === 0) {
    fail(`Bundle check failed: no text files found in ${ROOT_LABEL}.`);
  }

  if (findings.size > 0) {
    const sorted = [...findings.values()].sort(
      (left, right) => left.file.localeCompare(right.file) || left.label.localeCompare(right.label),
    );
    for (const finding of sorted) {
      console.error(`${finding.file}: ${finding.label}`);
    }
    console.error(`Bundle check failed: ${findings.size} forbidden marker(s) found in ${ROOT_LABEL}.`);
    process.exit(1);
  }

  console.log(
    `Bundle check passed: scanned ${counts.scanned} text file(s) in ${ROOT_LABEL} (skipped ${counts.binary} binary, ${counts.other} other).`,
  );
}

try {
  main();
} catch (error) {
  fail(`Bundle check failed: cannot scan ${ROOT_LABEL} (${errorCode(error)}).`);
}
