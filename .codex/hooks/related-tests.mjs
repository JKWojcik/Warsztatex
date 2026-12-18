import { collectEditedFiles, groupByRoot, readPayload, runLocalCli, TEST_EXTENSIONS } from "./lib.mjs";

function main() {
  const payload = readPayload();
  const files = collectEditedFiles(payload, TEST_EXTENSIONS);
  if (files.length === 0) {
    return 0;
  }

  const failures = [];
  for (const [root, group] of groupByRoot(files)) {
    const relativePaths = group.map((file) => file.relative);
    const result = runLocalCli(root, "node_modules/vitest/vitest.mjs", ["related", ...relativePaths, "--run"], 50_000);
    if (!result.ok) {
      const heading = result.missing
        ? `Vitest could not run for ${relativePaths.join(", ")} (${root}):`
        : `Tests related to ${relativePaths.join(", ")} fail:`;
      failures.push(`${heading}\n${result.output}`);
    }
  }

  if (failures.length > 0) {
    process.stderr.write(`Fix the failing tests before continuing:\n\n${failures.join("\n\n")}\n`);
    return 2;
  }
  return 0;
}

process.exitCode = main();
