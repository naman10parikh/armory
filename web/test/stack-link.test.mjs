// A /stack share link keeps the row it names after a re-rank moves that row below the shelf's top rows. The page is
// TSX, which Node does not strip, so this runs a copy of slotFor (it holds no JSX) with stand-ins for its imports.
// Run with plain node from 23.6, or Node 22.6 or newer and --experimental-strip-types.
import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { pathToFileURL } from "node:url";

const src = readFileSync(new URL("../src/app/stack/page.tsx", import.meta.url), "utf8");
const from = src.indexOf("const ALTERNATES");
const to = src.indexOf("export default async function StackPage");
assert.ok(from > 0 && to > from, "page.tsx is laid out as this test expects");

// One pick, then eight ranked rows, best first: store-1 to store-8.
const STUBS = `
const shelf = Array.from({ length: 8 }, (_, i) => ({ name: "store-" + (i + 1), desc: "", url: null, universal: 90 - i }));
const rowsFor = () => shelf;
const stackFor = () => null;
const resolvedPicksFor = () => [{ name: "the-pick", armoryName: "the-pick", row: null, url: "", why: "", rank: null }];
const picksInScoreOrder = (picks) => picks;
const clampWords = (text) => text;
`;
const copy = join(mkdtempSync(join(tmpdir(), "armory-stack-")), "slot.ts");
writeFileSync(copy, `${STUBS}\n${src.slice(from, to)}\nexport { slotFor };\n`);
const { slotFor } = await import(pathToFileURL(copy).href);

const values = (slot) => slot.options.map((o) => o.value);
const TOP = ["the-pick", "store-1", "store-2", "store-3", "store-4", "store-5"];

test("stack: a link that names a row below the shelf's top rows still opens with that row", () => {
  const slot = slotFor("memory", { memory: "store-7" });
  assert.equal(slot.chosen, "store-7");
  assert.equal(slot.row?.name, "store-7");
  assert.equal(slot.isDefault, false);
  assert.deepEqual(values(slot), [...TOP, "store-7", "none"]);
});

test("stack: a top row is offered once, and a name that is not on the shelf gives the pick", () => {
  assert.deepEqual(values(slotFor("memory", { memory: "store-2" })), [...TOP, "none"]);
  const unknown = slotFor("memory", { memory: "not-a-row" });
  assert.equal(unknown.chosen, "the-pick");
  assert.deepEqual(values(unknown), [...TOP, "none"]);
});
