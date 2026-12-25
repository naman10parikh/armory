#!/usr/bin/env node
// Component catalog generator. Walks brain/components/<type>/*.md, parses YAML
// frontmatter (minimal hand-rolled parser, zero npm deps), writes catalog.json.
// Counts are COMPUTED, never hardcoded. Run: node ingest/catalog.mjs
import { readdirSync, readFileSync, writeFileSync, existsSync } from "node:fs";
import { gzipSync } from "node:zlib";
import { join, dirname, basename } from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..");
const COMPONENTS = join(ROOT, "brain", "components");
const OUT = join(ROOT, "catalog.json");

// The 12 category dirs (the `type:` value === the folder). Source of truth.
export const TYPES = [
  "mcps", "skills", "hooks", "subagents", "identity", "memory",
  "claudemd-rules", "clis-tools", "evals", "observability",
  "infrastructure", "workflows",
];

// Fields the catalog emits per component, with their default when absent.
//
// ⚠ THIS LIST IS DESTRUCTIVE. A key that is NOT here is dropped from catalog.json on every rebuild,
// silently, even when the markdown still carries it. That has cost us live data three times:
//   • the star backfill wrote catalog.json → a rebuild reverted all 19,367 stars
//   • the same rebuild dropped enrichment  → tested 60 → 3, mentions 275 → 0
//   • `mentions` was missing from this map → 275 → 0 again on the next nightly run
// So a new signal takes THREE edits: here, in scripts/persist-signals-to-brain.mjs's FIELDS array,
// and in the component note's frontmatter. Miss any one and the next rebuild deletes it.
const FIELDS = {
  name: "", type: "", description: "", source_repo: "", source_url: "",
  license: "", cli_compat: [], maturity: "", stars: null, eval_score: null,
  // `mentions` is a ranking signal (weight 1.2 — a practitioner citing the tool in the wild).
  mentions: null,
  // `forks` is a ranking signal (weight 0.8 — someone copied it, not just bookmarked it), GitHub repo
  // roots only. `pushed_at` is NOT a signal: it is metadata that breaks ties and raises a Stale flag.
  // Both are written by scripts/backfill-stars.mjs in the same GraphQL call that fetches stars.
  forks: null, pushed_at: "",
  verified_at: "", related: [], tags: [],
};

// --- Minimal frontmatter parser (~30 lines) -------------------------------
// Handles: scalars, "null", numbers, [inline, lists], folded (>) blocks,
// and block lists ("- item"). Enough for the component contract; not full YAML.
export function parseFrontmatter(raw) {
  const m = raw.match(/^---\r?\n([\s\S]*?)\r?\n---/);
  if (!m) return {};
  const lines = m[1].split(/\r?\n/);
  const out = {};
  let key = null, folded = false, foldBuf = [], listBuf = null;
  const flush = () => {
    if (folded && key) { out[key] = foldBuf.join(" ").trim(); foldBuf = []; folded = false; }
    // A key with no value and no items is empty (null), so the required-field checks catch it.
    if (listBuf && key) { out[key] = listBuf.length ? listBuf : null; listBuf = null; }
  };
  for (const line of lines) {
    if (folded) { // collecting a folded (>) block until a non-indented line
      if (/^\s+\S/.test(line) || line.trim() === "") { foldBuf.push(line.trim()); continue; }
      flush();
    }
    if (listBuf && /^\s*-\s+/.test(line)) { listBuf.push(unquote(line.replace(/^\s*-\s+/, "").trim())); continue; }
    if (listBuf) flush();
    const kv = line.match(/^([A-Za-z0-9_]+):\s*(.*)$/);
    if (!kv) continue;
    flush();
    key = kv[1];
    const val = kv[2].trim();
    if (/^[>|][-+0-9]*(\s+#.*)?$/.test(val)) { folded = true; foldBuf = []; } // also ">-" and "> # comment"
    else if (val === "") { listBuf = []; } // expect a block list (or stays empty)
    else if (val.startsWith("[")) { out[key] = parseInline(val); }
    else { out[key] = coerce(stripComment(val)); }
  }
  flush();
  return out;
}

function stripComment(v) {
  if (v.startsWith('"') || v.startsWith("'")) return v; // don't strip inside quotes
  return v.replace(/\s+#.*$/, "").trim();
}
function parseInline(v) {
  const inner = v.replace(/^\[/, "").replace(/\].*$/, "").trim();
  if (!inner) return [];
  return inner.split(",").map((s) => unquote(s.trim())).filter((s) => s !== "");
}
// Every list in the contract (tags, related, cli_compat) holds names, so an item stays text: 2024 is a tag.
function unquote(v) {
  return v.replace(/^["']/, "").replace(/["']$/, "");
}
function coerce(v) {
  if (v === "null" || v === "~" || v === "") return null;
  if (v === "true") return true;
  if (v === "false") return false;
  if (/^-?\d+(\.\d+)?$/.test(v)) return Number(v);
  return unquote(v);
}

// One catalog row from a note's frontmatter. `title` is the name a person sees, carried only when a note sets
// it because the slug alone would not do: a slug that took a collision suffix (clis-tools/microsoft-playwright-2
// reads "microsoft-playwright") or one that would mislead (mcps/microsoft-playwright, the MCP server, reads
// "microsoft-playwright-mcp" after its repository). The slug stays its URL. Every other row shows its slug and
// has no `title` key, so none changes shape.
export function componentOf(fm, type, file) {
  const component = {};
  for (const [k, def] of Object.entries(FIELDS)) {
    component[k] = fm[k] ?? def;
  }
  if (fm.title) component.title = fm.title;
  component.path = `components/${type}/${file}`;
  return component;
}

// --- Walk + build ----------------------------------------------------------
export function buildCatalog() {
  const components = [];
  const by_type = Object.fromEntries(TYPES.map((t) => [t, 0]));
  for (const type of TYPES) {
    const dir = join(COMPONENTS, type);
    if (!existsSync(dir)) continue;
    for (const file of readdirSync(dir)) {
      if (!file.endsWith(".md")) continue;
      const slug = basename(file, ".md");
      if (slug === type) continue; // skip the category hub note (e.g. mcps/mcps.md)
      components.push(componentOf(parseFrontmatter(readFileSync(join(dir, file), "utf8")), type, file));
      by_type[type] += 1;
    }
  }
  components.sort((a, b) =>
    a.type === b.type ? a.name.localeCompare(b.name) : a.type.localeCompare(b.type)
  );
  return {
    generated_at: new Date().toISOString(),
    counts: { total: components.length, by_type },
    ...githubRead(),
    components,
  };
}

// When the GitHub figures (stars, forks, last commit) were read, from the log scripts/backfill-stars.mjs
// keeps. `latest` is the newest read. `since` is the newest date from which the reads, counted back from
// the newest, add up to 90% of the repository roots: one full read, or a week of nightly slices. A row
// does not carry its own read date, so the site states this range beside its numbers (CP138 T23).
function githubRead() {
  const log = join(ROOT, "brain", "lookup", "github-reads.json");
  if (!existsSync(log)) return {};
  const reads = (JSON.parse(readFileSync(log, "utf8")).reads || [])
    .filter((r) => r && r.date && r.repos > 0 && r.of > 0)
    .sort((a, b) => b.date.localeCompare(a.date));
  if (!reads.length) return {};
  let covered = 0, since = null;
  for (const r of reads) {
    covered += r.repos;
    if (covered >= 0.9 * reads[0].of) { since = r.date; break; }
  }
  return { github_read: { since, latest: reads[0].date } };
}

// catalog.json is committed; the CI workflow fails the build if it goes stale.
// `generated_at` changes every run, so compare structure-only when checking drift.
function main() {
  const catalog = buildCatalog();
  const text = JSON.stringify(catalog, null, 2) + "\n";
  writeFileSync(OUT, text);
  // docs/CATALOG-SIZE.md: the same catalog gzipped (~7 MB for ~53 MB), which the engine and the site
  // read first. The plain file stays: Sentinel and the Energy platform read it by path. The .gz is
  // gitignored, since a gzip blob committed nightly would grow the pack by its full size every night.
  writeFileSync(`${OUT}.gz`, gzipSync(text, { level: 9 }));
  const { total, by_type } = catalog.counts;
  console.log(`component catalog → ${OUT}`);
  console.log(`  total: ${total}`);
  for (const t of TYPES) console.log(`  ${t}: ${by_type[t]}`);
}

if (import.meta.url === `file://${process.argv[1]}`) main();
