// Lowest First on the leaderboard: rows with the same score share a rank, as they do Highest First.
// rows.ts imports "server-only" and a JSON file, which only the site's build resolves, so this runs a copy without
// them, over a small catalog in a temp folder. Node strips the TypeScript: run with plain node from 23.6.
import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { pathToFileURL } from "node:url";

const at = (path) => JSON.stringify(new URL(path, import.meta.url).href);
let src = readFileSync(new URL("../src/lib/rows.ts", import.meta.url), "utf8");
for (const [from, to] of [
  ['import "server-only";', ""],
  ['"../../lib/rank.mjs"', at("../../lib/rank.mjs")],
  ['import { isInstallable } from "./installable";', "const isInstallable = () => false;"],
]) {
  assert.ok(src.includes(from), `rows.ts holds ${from} as this test expects`);
  src = src.replace(from, () => to);
}
// The copy sits in another folder, so each file beside rows.ts is imported by its full path.
src = src.replace(/ from "\.\/([\w-]+)";/g, (_, name) => ` from ${at(`../src/lib/${name}.ts`)};`);

const row = (name, stars, day) => ({
  name, type: "mcps", description: name, source_url: `https://github.com/a/${name}`, stars, tags: [],
  pushed_at: `2026-12-${day}T00:00:00Z`,
});
const dir = mkdtempSync(join(tmpdir(), "armory-rows-asc-"));
writeFileSync(join(dir, "rows.ts"), src);
writeFileSync(join(dir, "catalog.json"), JSON.stringify({
  generated_at: "2026-12-25T00:00:00Z",
  components: [row("low", 1, "01"), row("tie-a", 5, "02"), row("tie-b", 5, "03"), row("tie-c", 5, "04")],
}));
process.chdir(dir); // rows.ts reads the catalog from the working directory
const { leaderboardPage } = await import(pathToFileURL(join(dir, "rows.ts")).href);
const page = (offset, limit) =>
  leaderboardPage({ component: null, domain: null, vertical: null, sort: "universal", dir: "asc", offset, limit }).rows;

test("leaderboardPage: lowest first, equal scores share a rank", () => {
  const rows = page(0, 10);
  assert.equal(rows[0].name, "low");
  assert.deepEqual(rows.map((r) => r.rank), [1, 2, 2, 2]);
});

test("leaderboardPage: lowest first, a tie keeps its rank on the next page", () => {
  assert.deepEqual(page(2, 2).map((r) => r.rank), [2, 2]);
});
