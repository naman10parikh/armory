// Rows with the same exact score share a rank on every leaderboard page (web/src/lib/rows.ts leaderboardPage). The
// module imports "server-only" and paths only the site's build resolves, so this runs a copy with them replaced, over
// a small catalog in a temporary folder. Node strips the TypeScript: run with plain node from 23.6.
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
  ['"./catalog-file"', at("../src/lib/catalog-file.ts")],
  ['"./format"', at("../src/lib/format.ts")],
  ['"./install-name"', at("../src/lib/install-name.ts")],
  ['import { isInstallable } from "./installable";', "const isInstallable = () => false;"],
]) {
  assert.ok(src.includes(from), `rows.ts holds ${from} as this test expects`);
  src = src.replace(from, to);
}
const dir = mkdtempSync(join(tmpdir(), "armory-ranks-"));
writeFileSync(join(dir, "rows.ts"), src);
const row = (name, stars) => ({ name, type: "mcps", description: "", stars, source_url: `https://github.com/a/${name}` });
writeFileSync(join(dir, "catalog.json"), JSON.stringify({
  generated_at: "2026-09-28T00:00:00.000Z",
  components: [row("top", 50), row("tie-a", 20), row("tie-b", 20), row("tie-c", 20), row("last", 10)],
}));
writeFileSync(join(dir, "changes.json"), JSON.stringify({ available: false }));
process.chdir(dir);
const { leaderboardPage } = await import(pathToFileURL(join(dir, "rows.ts")).href);

const ranks = (offset, limit) =>
  leaderboardPage({ component: null, domain: null, vertical: null, sort: "universal", dir: "desc", offset, limit })
    .rows.map((r) => [r.name, r.rank]);

test("leaderboardPage: a tie that crosses a page break keeps one rank", () => {
  assert.deepEqual(ranks(0, 5), [["top", 1], ["tie-a", 2], ["tie-b", 2], ["tie-c", 2], ["last", 5]]);
  assert.deepEqual(ranks(0, 3), [["top", 1], ["tie-a", 2], ["tie-b", 2]]);
  assert.deepEqual(ranks(3, 3), [["tie-c", 2], ["last", 5]]);
});

test("leaderboardPage: a page that starts with a new score starts at its own position", () => {
  assert.deepEqual(ranks(4, 4), [["last", 5]]);
});
