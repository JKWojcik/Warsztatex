import { spawnSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";

const TEST_EXTENSIONS = new Set([".ts", ".tsx", ".js", ".jsx", ".mjs", ".cjs"]);

function childEnv() {
  const env = { ...process.env };
  delete env.GIT_DIR;
  delete env.GIT_INDEX_FILE;
  delete env.GIT_WORK_TREE;
  delete env.GIT_COMMON_DIR;
  delete env.GIT_PREFIX;
  return env;
}

function git(cwd, args) {
  return spawnSync("git", ["-C", cwd, ...args], { encoding: "utf8" });
}

function main() {
  const cwd = process.cwd();
  const toplevel = git(cwd, ["rev-parse", "--show-toplevel"]);
  if (toplevel.error || toplevel.status !== 0) {
    return 0;
  }
  const root = path.resolve(toplevel.stdout.trim());

  const staged = git(root, ["diff", "--cached", "--name-only", "--diff-filter=ACMR", "-z"]);
  if (staged.status !== 0) {
    process.stderr.write(`git diff --cached failed:\n${staged.stderr.trim()}\n`);
    return 1;
  }

  const files = staged.stdout
    .split("\0")
    .filter((entry) => entry !== "")
    .filter((relative) => TEST_EXTENSIONS.has(path.extname(relative).toLowerCase()))
    .filter((relative) => {
      try {
        return fs.statSync(path.join(root, relative)).isFile();
      } catch {
        return false;
      }
    })
    .sort();

  if (files.length === 0) {
    return 0;
  }

  const vitestBin = path.join(root, "node_modules", "vitest", "vitest.mjs");
  if (!fs.existsSync(vitestBin)) {
    process.stderr.write(`Vitest not found at ${vitestBin}. Run "npm install" first.\n`);
    return 1;
  }

  const result = spawnSync(process.execPath, [vitestBin, "related", ...files, "--run"], {
    cwd: root,
    stdio: "inherit",
    env: childEnv(),
  });
  if (result.error) {
    process.stderr.write(`Failed to start Vitest: ${result.error.message}\n`);
    return 1;
  }
  return result.status ?? 1;
}

process.exitCode = main();
