import fs from "node:fs";
import path from "node:path";
import {
  gitToplevel,
  LINT_EXTENSIONS,
  listChangedFiles,
  payloadString,
  readPayload,
  runLocalCli,
  writeJson,
} from "./lib.mjs";

function main() {
  const payload = readPayload();

  if (payload.stop_hook_active === true) {
    writeJson({});
    return 0;
  }

  const cwd = payloadString(payload, "cwd") ?? process.cwd();
  const root = gitToplevel(cwd);
  if (!root) {
    writeJson({ systemMessage: `end-of-turn: no git checkout at ${cwd}, nothing checked.` });
    return 0;
  }

  const changed = listChangedFiles(root);
  if (changed.length === 0) {
    writeJson({});
    return 0;
  }

  const lintFiles = changed.filter((relative) => {
    if (!LINT_EXTENSIONS.has(path.extname(relative).toLowerCase())) {
      return false;
    }
    try {
      return fs.statSync(path.join(root, relative)).isFile();
    } catch {
      return false;
    }
  });

  const report = [];

  if (lintFiles.length > 0) {
    const lint = runLocalCli(root, "node_modules/eslint/bin/eslint.js", ["--quiet", ...lintFiles], 25_000);
    if (!lint.ok) {
      const heading = lint.missing ? `ESLint could not run in ${root}:` : `ESLint errors in changed files (${root}):`;
      report.push(`${heading}\n${lint.output}`);
    }

    const tests = runLocalCli(root, "node_modules/vitest/vitest.mjs", ["related", ...lintFiles, "--run"], 45_000);
    if (!tests.ok) {
      const heading = tests.missing ? `Vitest could not run in ${root}:` : `Unit tests fail (${root}):`;
      report.push(`${heading}\n${tests.output}`);
    }
  }

  const typecheck = runLocalCli(root, "node_modules/astro/bin/astro.mjs", ["check"], 40_000);
  if (!typecheck.ok) {
    const heading = typecheck.missing ? `Typecheck could not run in ${root}:` : `Typecheck fails (${root}):`;
    report.push(`${heading}\n${typecheck.output}`);
  }

  if (report.length > 0) {
    process.stderr.write(`Fix these before you finish:\n\n${report.join("\n\n")}\n`);
    return 2;
  }

  writeJson({});
  return 0;
}

process.exitCode = main();
