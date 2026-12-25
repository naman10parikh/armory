// A very long question is cut before it is scored: every distinct word is scored against every catalog row, so an
// uncapped one hangs the server. ask-core.ts imports ./installable, whose JSON import only the site's bundler
// resolves, so this runs a copy with that import stubbed and the others made absolute. Node strips the TypeScript:
// run with Node 22.6 or newer and --experimental-strip-types, or plain node from 23.6.
import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { pathToFileURL } from "node:url";

const at = (path) => JSON.stringify(new URL(path, import.meta.url).href);
const swaps = [
  ['import { isInstallable } from "./installable";', "const isInstallable = () => false;"],
  ['from "./catalog-file"', `from ${at("../src/lib/catalog-file.ts")}`],
  ['from "./format"', `from ${at("../src/lib/format.ts")}`],
  ['from "./install-name"', `from ${at("../src/lib/install-name.ts")}`],
  ['from "../../lib/rank.mjs"', `from ${at("../lib/rank.mjs")}`],
];
let src = readFileSync(new URL("../src/lib/ask-core.ts", import.meta.url), "utf8");
for (const [from, to] of swaps) {
  assert.ok(src.includes(from), `ask-core.ts has ${from} as this test expects`);
  src = src.replace(from, to);
}
const dir = mkdtempSync(join(tmpdir(), "armory-ask-"));
writeFileSync(join(dir, "ask-core.ts"), src);
writeFileSync(join(dir, "catalog.json"), JSON.stringify({ components: [
  { name: "redis", type: "mcps", description: "Read and write a cache", tags: [], source_url: "https://github.com/a/redis" },
] }));
process.chdir(dir); // catalog-file.ts reads the catalog from the working directory
delete process.env.GEMINI_API_KEY; // the keyword path: no network
const { askCatalog } = await import(pathToFileURL(join(dir, "ask-core.ts")).href);

test("askCatalog: a very long question is cut, and its opening words still find the row", async () => {
  const long = `redis ${Array.from({ length: 20_000 }, (_, i) => `word${i}`).join(" ")}`;
  const answer = await askCatalog(long);
  assert.ok(answer.interpretation.keywords.length < 1000, `${answer.interpretation.keywords.length} words were scored`);
  assert.deepEqual(answer.items.map((i) => i.name), ["redis"]);
});
