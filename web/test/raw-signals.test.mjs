// A card with no scored row (the Related list on a detail page) states the same stars, installs and test result as
// the ranking engine does for that row (web/src/lib/raw-signals.ts). Node strips the TypeScript: run with Node 22.6
// or newer and --experimental-strip-types, or plain node from 23.6.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { computeRows } from "../../lib/rank.mjs";
import { rawSignals } from "../src/lib/raw-signals.ts";

const row = (name, source_url, stars, eval_score = null) => ({
  name, type: "mcps", description: "A server.", source_repo: "", source_url, stars, eval_score, mentions: null, forks: null, tags: [],
});
const zero = row("zero", "https://github.com/o/zero", 0);
const smithery = row("smithery", "https://smithery.ai/servers/o/meeting-mcp", 3031);
const file = row("file", "https://github.com/o/r/blob/main/SKILL.md", 900);
const root = row("root", "https://github.com/o/root", 42, 1);
const readme = row("readme", "https://github.com/o/readme#readme", 7);

test("raw signals: 0 stars is no signal, a registry's figure is installs, and a file has no stars of its own", () => {
  assert.equal(rawSignals(zero).stars, null);
  assert.equal(rawSignals(smithery).stars, null);
  assert.equal(rawSignals(smithery).usage, 3031);
  assert.equal(rawSignals(file).stars, null);
  assert.equal(rawSignals(root).stars, 42);
  assert.equal(rawSignals(root).tested, 1);
});

test("raw signals: the same stars, installs and test result as the engine, row by row", () => {
  const rows = [zero, smithery, file, root, readme];
  computeRows(rows).forEach((scored, i) => {
    const { stars, usage, tested } = rawSignals(rows[i]);
    const { stars: s, usage: u, tested: t } = scored.signals;
    assert.deepEqual({ stars, usage, tested }, { stars: s, usage: u, tested: t }, rows[i].name);
  });
});

test("raw signals: the card draws them and never the catalog's stars field itself", () => {
  const card = readFileSync(new URL("../src/components/component-card.tsx", import.meta.url), "utf8");
  assert.ok(card.includes("rawSignals(component)"));
  assert.ok(!card.includes("component.stars"));
});
