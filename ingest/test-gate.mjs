#!/usr/bin/env node
// Armory test-gate — the Hamel testing pyramid as a promote/no-drift gate.
//   L1 functional (schema): frontmatter parses · required fields · valid type · slug name · text is text, tags a list.
//   L2 behavioral: the component is actually USABLE gear, not an empty husk — non-trivial
//      description, resolvable source_url shape, non-empty body, tags present. This is what
//      stops skills going stale/adrift (chairman's ask): a drifting entry fails L2.
//   L3 semantic ("does it still work"): handled by `claude -p` in autolab.yml (out of scope here).
//   /stack picks (full-catalog run only): every pick and runner-up in web/src/data/stack.json sits on
//      its own shelf, and one below the shelf's top row carries a `reason`, so a re-rank cannot drop the why.
//      One at the top carries none, because no page shows it there and a re-rank leaves it stale.
// Deterministic, zero-dep, CI-safe. Run: node ingest/test-gate.mjs [dir or page]  (default brain/components).
// Exit 0 = PASS · 1 = functional failures or a /stack pick gap (hard block) · 2 = behavioral drift over tolerance.
import { readdirSync, readFileSync, existsSync, statSync } from "node:fs";
import { join, dirname, basename, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { parseFrontmatter } from "./catalog.mjs";
import { computeRows, orderByScore } from "../lib/rank.mjs";

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..");
const TYPES = new Set([
  "mcps", "skills", "subagents", "hooks", "claudemd-rules", "clis-tools",
  "evals", "observability", "infrastructure", "workflows", "identity", "memory",
]);
// The contract's text fields (CONTRIBUTING.md).
const TEXT = ["name", "description", "source_repo", "source_url", "license", "verified_at"];

function walk(dir, acc = []) {
  if (!existsSync(dir)) return acc;
  for (const e of readdirSync(dir)) {
    const f = join(dir, e);
    if (statSync(f).isDirectory()) walk(f, acc);
    // skip READMEs/MOCs and per-type hub pages (e.g. skills/skills.md — navigation, not a component)
    else if (f.endsWith(".md") && !/^(README|MOC|index)\.md$/i.test(e) && e.replace(/\.md$/, "") !== basename(dir)) acc.push(f);
  }
  return acc;
}

// Grade one component. Returns {l1:[failures], l2:[failures]}. Empty arrays = pass.
export function gradeComponent(raw) {
  const l1 = [], l2 = [];
  let fm;
  try { fm = parseFrontmatter(raw); } catch (e) { return { l1: [`frontmatter parse: ${e.message}`], l2 }; }
  // L1 — functional / schema
  if (!fm.name || !/^[a-z0-9][a-z0-9-]*$/.test(String(fm.name))) l1.push("name not a valid slug");
  if (!TYPES.has(fm.type)) l1.push(`type "${fm.type}" not one of the 12`);
  if (!("description" in fm)) l1.push("missing description");
  // `[Beta] Drives a browser` reads back as a list, 2048 as a number, and `tags: browser` is not a list. A search
  // reads every row, so one such note would stop every search on the site, in the CLI and in the MCP server.
  for (const k of TEXT) if (fm[k] != null && typeof fm[k] !== "string") l1.push(`${k} is not text: put it in quotes`);
  if (fm.tags != null && !Array.isArray(fm.tags)) l1.push("tags is not a list: write [one, two]");
  // L2 — behavioral / usability (anti-drift)
  const desc = String(fm.description || "").trim();
  if (desc.length < 12) l2.push("description too thin (<12 chars) — husk/stale");
  if (desc && desc.toLowerCase() === String(fm.name || "").replace(/-/g, " ")) l2.push("description == name (no info)");
  const url = String(fm.source_url || "");
  if (url && !/^https?:\/\//.test(url)) l2.push("source_url is not a URL");
  if (!Array.isArray(fm.tags) || fm.tags.length === 0) l2.push("no tags");
  const body = raw.replace(/^---[\s\S]*?---/, "").trim();
  if (body.length < 30) l2.push("body too short — not usable gear");
  return { l1, l2 };
}

// Every /stack pick and runner-up must be listed on its own shelf (the rows filed under its `aggregates`
// that do the shelf's job, lib/rank.mjs SHELF_FIT), and one that sits below the shelf's top row must say
// why in `reason` (CP138). "Below" is what the site prints as a rank above 1: a lower exact score than the
// top ranked row, or no score at all. A pick at the top needs no `reason`: the pages and /api/stack show one
// only below the top, so a reason kept there goes stale unseen (CP138 PR E). That goes to `stale` as a
// warning, not a gap: scores move every night, and on 27 December 2026 one such reason, which no page shows,
// stopped the whole nightly intake (CP166). Pure: pass stack.json and the rows computeRows made. One line per gap.
export function stackPickGaps(stack, rows, stale = []) {
  const ordered = orderByScore(rows);
  const gaps = [];
  for (const c of stack.components ?? []) {
    const shelf = ordered.filter((r) => c.aggregates.includes(r.component) && r.fits !== false);
    const top = shelf.find((r) => r.scores.universal != null) ?? null;
    for (const p of c.picks ?? []) {
      if (!p.armoryName) continue; // Not Indexed: nothing to rank
      const row = shelf.find((r) => r.name === p.armoryName);
      if (!row) {
        gaps.push(`${c.slug}: ${p.armoryName} is not listed on its shelf (missing, filed elsewhere, or not made for the job)`);
        continue;
      }
      const below = row.scores.universal == null || (top != null && row.scores.exact < top.scores.exact);
      const reason = String(p.reason ?? "").trim();
      if (below && !reason) gaps.push(`${c.slug}: ${p.armoryName} sits below ${top?.name ?? "the top row"} and has no reason`);
      if (!below && reason) stale.push(`${c.slug}: ${p.armoryName} is the top row and still has a reason, which no page shows`);
    }
  }
  return gaps;
}

function stackPickGapsOnDisk() {
  const stack = JSON.parse(readFileSync(join(ROOT, "web/src/data/stack.json"), "utf8"));
  const catalog = JSON.parse(readFileSync(join(ROOT, "catalog.json"), "utf8"));
  const stale = [];
  return { picks: stack.components.reduce((n, c) => n + c.picks.length, 0), gaps: stackPickGaps(stack, computeRows(catalog.components), stale), stale };
}

function main(argv) {
  const dir = resolve(ROOT, argv[2] || "brain/components");
  if (!existsSync(dir)) { console.error(`::error:: ${dir} does not exist, so nothing was graded.`); process.exit(1); }
  const files = statSync(dir).isDirectory() ? walk(dir) : [dir];
  let l1f = 0, l2f = 0;
  const sample = [];
  for (const f of files) {
    const { l1, l2 } = gradeComponent(readFileSync(f, "utf8"));
    if (l1.length) { l1f++; if (sample.length < 12) sample.push(`L1 ${f.replace(ROOT + "/", "")}: ${l1[0]}`); }
    if (l2.length) { l2f++; if (sample.length < 12) sample.push(`L2 ${f.replace(ROOT + "/", "")}: ${l2[0]}`); }
  }
  const total = files.length;
  const l2rate = total ? l2f / total : 0;
  console.log(`test-gate: ${total} components · L1(functional) fail ${l1f} · L2(behavioral) fail ${l2f} (${(l2rate * 100).toFixed(2)}%)`);
  for (const s of sample) console.log("  - " + s);
  // The /stack check needs the whole catalog, so a run over one folder of candidates skips it.
  const stack = argv[2] ? null : stackPickGapsOnDisk();
  if (stack) {
    console.log(`test-gate: ${stack.picks} /stack picks · ${stack.gaps.length} off their shelf or below its top row without a reason`);
    for (const g of stack.gaps) console.log("  - " + g);
    for (const s of stack.stale) console.log(`::warning:: ${s}. Drop it from web/src/data/stack.json when you next edit the picks.`);
  }
  if (l1f > 0) { console.error(`::error:: ${l1f} functional failures — block (no broken schema enters).`); process.exit(1); }
  if (stack?.gaps.length) { console.error(`::error:: ${stack.gaps.length} /stack pick gaps: give each pick below the top a reason in web/src/data/stack.json, or put it back on its shelf.`); process.exit(1); }
  if (l2rate > 0.02) { console.error(`::error:: behavioral fail ${(l2rate * 100).toFixed(2)}% > 2% — components drifting/stale.`); process.exit(2); }
  console.log("test-gate: PASS");
}

if (import.meta.url === `file://${process.argv[1]}`) main(process.argv);
