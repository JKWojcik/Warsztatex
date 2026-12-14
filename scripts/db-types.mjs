// Generates src/lib/database.types.ts only after `supabase gen types` succeeds,
// so a stopped local stack cannot truncate the committed artifact.
// Zero dependencies on purpose. Run via `npm run db:types`.

import { spawnSync } from "node:child_process";
import { renameSync, writeFileSync } from "node:fs";

const target = "src/lib/database.types.ts";
const temp = `${target}.tmp`;

const result = spawnSync("supabase gen types typescript --local --schema public", {
  encoding: "utf8",
  shell: true,
});

if (result.error) console.error(result.error.message);

if (result.status !== 0 || !result.stdout.trim()) {
  if (result.stderr) console.error(result.stderr.trim());
  console.error("Database types were not regenerated; existing file left untouched.");
  process.exit(result.status || 1);
}

writeFileSync(temp, result.stdout);
renameSync(temp, target);
console.log(`Regenerated ${target}`);
