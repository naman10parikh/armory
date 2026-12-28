// /formula: the two halves printed for a worked example add up to the score beside them, cut to one decimal.
// Renders the real page over a small catalog. Needs web/node_modules (typescript, react, react-dom).
import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { register } from "node:module";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { computeRows } from "../../lib/rank.mjs";

// Test-only module hook: resolve "@/x" and extensionless imports, and compile .ts and .tsx, as the bundler does.
const HOOK = `
import { existsSync, readFileSync } from "node:fs";
import { createRequire } from "node:module";
import { fileURLToPath } from "node:url";
let at, ts;
export function initialize(data) { at = data; ts = createRequire(at.pkg)("typescript"); }
export async function resolve(specifier, context, next) {
  const alias = specifier.startsWith("@/");
  if (!alias && !specifier.startsWith(".")) return next(specifier, context);
  const href = alias ? new URL(specifier.slice(2), at.src).href : new URL(specifier, context.parentURL).href;
  if (href.endsWith("/web/lib/rank.mjs")) return next(at.rank, context);
  if (!href.startsWith(at.src)) return next(specifier, context);
  const url = [href, href + ".ts", href + ".tsx"].find((u) => (u.endsWith(".ts") || u.endsWith(".tsx")) && existsSync(fileURLToPath(u)));
  return url ? { url, format: "module", shortCircuit: true } : next(specifier, context);
}
export async function load(url, context, next) {
  if (!url.startsWith(at.src)) return next(url, context);
  const compilerOptions = { module: ts.ModuleKind.ESNext, target: ts.ScriptTarget.ES2022, jsx: ts.JsxEmit.ReactJSX };
  const source = ts.transpileModule(readFileSync(fileURLToPath(url), "utf8"), { compilerOptions, fileName: fileURLToPath(url) }).outputText;
  return { format: "module", source, shortCircuit: true };
}
`;
register("data:text/javascript," + encodeURIComponent(HOOK), {
  parentURL: import.meta.url,
  data: {
    src: new URL("../src/", import.meta.url).href,
    rank: new URL("../../lib/rank.mjs", import.meta.url).href,
    pkg: new URL("../package.json", import.meta.url).href,
  },
});
const { default: FormulaPage } = await import("../src/app/formula/page.tsx");

function render(components) {
  const dir = mkdtempSync(join(tmpdir(), "armory-formula-"));
  const before = process.cwd();
  try {
    writeFileSync(join(dir, "catalog.json"), JSON.stringify({ components }));
    process.chdir(dir); // the page reads the catalog from the working directory
    return renderToStaticMarkup(createElement(FormulaPage));
  } finally {
    process.chdir(before);
    rmSync(dir, { recursive: true, force: true });
  }
}

test("formula: the printed halves add up to the printed score", () => {
  const html = render(Array.from({ length: 67 }, (_, i) => ({
    name: `repo-${i + 1}`, type: "mcps", description: "A server.", source_url: `https://github.com/acme/repo-${i + 1}`, stars: i + 1,
  })));
  const sums = [...html.matchAll(/= ([\d.]+) \+ ([\d.]+)<\/td><td data-label="Score"[^>]*>([\d.]+)</g)];
  assert.ok(sums.length >= 2, "the page prints worked examples");
  for (const [, a, b, score] of sums) {
    const cut = Math.floor(Math.round((Number(a) + Number(b)) * 1e4) / 1000) / 10;
    assert.equal(cut.toFixed(1), score, `${a} + ${b} is printed beside ${score}`);
  }
});

test("formula: a failed install test is named and adds nothing, on this page and beside a score on /ask", async () => {
  const row = (name, held) => ({ name, type: "mcps", description: "A server.", source_url: `https://github.com/acme/${name}`, eval_score: 0, ...held });
  const example = (held) => /Tested · Failed<.*?data-label="Signals"[^>]*>([^<]*)<.*?data-label="Score"[^>]*>([^<]*)</s.exec(render([row("tool", held)])).slice(1);
  assert.deepEqual(example({}), ["failed install test  (adds nothing)", "—"]);
  assert.deepEqual(example({ stars: 7 }), ["7 stars → p100  ← strongest\nfailed install test  (adds nothing)", "80.0"]);
  const { evidenceOf } = await import("../src/components/ranked-row.tsx");
  for (const scored of computeRows([row("failed", { stars: 7 }), row("passed", { stars: 7, eval_score: 1 }), row("bare", {})])) {
    assert.equal(evidenceOf(scored.signals), scored.scores.evidence, scored.name);
  }
});
