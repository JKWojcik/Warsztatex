import { collectEditedFiles, groupByRoot, LINT_EXTENSIONS, readPayload, runLocalCli } from "./lib.mjs";

function main() {
  const payload = readPayload();
  const files = collectEditedFiles(payload, LINT_EXTENSIONS);
  if (files.length === 0) {
    return 0;
  }

  const failures = [];
  for (const [root, group] of groupByRoot(files)) {
    const relativePaths = group.map((file) => file.relative);
    const result = runLocalCli(root, "node_modules/eslint/bin/eslint.js", ["--quiet", ...relativePaths], 25_000);
    if (!result.ok) {
      const heading = result.missing
        ? `ESLint could not run for ${relativePaths.join(", ")} (${root}):`
        : `ESLint reported errors in ${relativePaths.join(", ")}:`;
      failures.push(`${heading}\n${result.output}`);
    }
  }

  if (failures.length > 0) {
    process.stderr.write(`Fix the lint errors in the edited file before continuing:\n\n${failures.join("\n\n")}\n`);
    return 2;
  }
  return 0;
}

process.exitCode = main();
