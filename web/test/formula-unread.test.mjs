// /formula: a repository whose stars were never read is not counted as one with 0 stars.
// Renders the real page over a small catalog. Needs web/node_modules (typescript, react, react-dom).
import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { register } from "node:module";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";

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

test("formula: only a recorded zero counts as a repository with 0 stars", () => {
  const row = (name, source_url, stars) => ({ name, type: "mcps", description: "A server.", source_url, stars });
  const html = render([
    row("starred", "https://github.com/acme/starred", 12),
    row("zero", "https://github.com/acme/zero", 0),
    row("renamed", "https://github.com/acme/renamed", null),
    row("readme", "https://github.com/acme/tool#readme", null),
  ]);
  const counted = (label) => new RegExp(`>([\\d,]+)</span><span[^>]*>${label}<`).exec(html)?.[1];
  assert.equal(counted("Repository with 0 stars"), "1");
  assert.equal(counted("Repository with no star count on file"), "2");
  assert.ok(!html.includes("each checked on GitHub"), "two of the rows were never answered");
});
