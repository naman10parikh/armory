// Ask (web/src/lib/ask-core.ts) retries without its filters when they match nothing. The answer must then not name
// the filters it dropped. The module reads the whole catalog and a JSON import only the site's bundler resolves, so
// this runs a copy with a two-row catalog and a stubbed reply. No network. Node strips the TypeScript: run with Node
// 22.6 or newer and --experimental-strip-types, or plain node from 23.6.
import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { pathToFileURL } from "node:url";

const dir = mkdtempSync(join(tmpdir(), "armory-ask-"));
const components = [
  { name: "excel-mcp", type: "mcps", description: "Edit excel files.", tags: [], source_url: "https://github.com/o/excel-mcp", stars: 10 },
  { name: "format-hook", type: "hooks", description: "Format on save.", tags: [], source_url: "https://github.com/o/format-hook", stars: 5 },
];
writeFileSync(join(dir, "catalog-file.mjs"), `export const readCatalogText = () => ${JSON.stringify(JSON.stringify({ components }))};\n`);
writeFileSync(join(dir, "installable.mjs"), "export const isInstallable = () => false;\n");

let src = readFileSync(new URL("../src/lib/ask-core.ts", import.meta.url), "utf8");
for (const [from, to] of [
  ['"./catalog-file"', '"./catalog-file.mjs"'],
  ['"./installable"', '"./installable.mjs"'],
  ['"./format"', JSON.stringify(new URL("../src/lib/format.ts", import.meta.url).href)],
  ['"./install-name"', JSON.stringify(new URL("../src/lib/install-name.ts", import.meta.url).href)],
  ['"../../lib/rank.mjs"', JSON.stringify(new URL("../../lib/rank.mjs", import.meta.url).href)],
]) {
  assert.ok(src.includes(from), `ask-core.ts imports ${from} as this test expects`);
  src = src.replace(from, () => to);
}
const copy = join(dir, "ask-core.ts");
writeFileSync(copy, src);
const { askCatalog } = await import(pathToFileURL(copy).href);

process.env.GEMINI_API_KEY = "unused";
const reply = (interpretation) => {
  globalThis.fetch = async () =>
    new Response(JSON.stringify({ candidates: [{ content: { parts: [{ text: JSON.stringify(interpretation) }] } }] }));
};

test("ask: filters that matched nothing are dropped from the answer too", async () => {
  reply({ keywords: ["excel"], component: "hook" });
  const r = await askCatalog("a hook for excel");
  assert.deepEqual(r.items.map((i) => i.name), ["excel-mcp"]);
  assert.equal(r.interpretation.component, undefined);
  assert.equal(r.summary, "Top 1 tools for excel.");
});

test("ask: a summary written for the dropped filters goes with them", async () => {
  reply({ keywords: ["excel"], component: "hook", summary: "Here are hooks for Excel." });
  const r = await askCatalog("a hook for excel");
  assert.deepEqual(r.items.map((i) => i.name), ["excel-mcp"]);
  assert.equal(r.summary, "Top 1 tools for excel.");
});

test("ask: a filter that was applied is still named", async () => {
  reply({ keywords: ["excel"], component: "mcp" });
  const r = await askCatalog("an mcp for excel");
  assert.deepEqual(r.items.map((i) => i.name), ["excel-mcp"]);
  assert.equal(r.interpretation.component, "mcp");
  assert.equal(r.summary, "Top 1 mcp for excel.");
});
