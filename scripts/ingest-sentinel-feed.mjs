#!/usr/bin/env node
// ingest-sentinel-feed.mjs — Armory's half of the Sentinel → Armory feed (CP137, T18/T20).
//
// Sentinel (the scout) emits one JSON: tools practitioners actually mention, each with how many
// independent notes cited it, classified against our catalog. This script applies it:
//   • `existing` rows → the `mentions` signal (monotone: never lowered), then MUST be persisted to the
//     brain markdown (scripts/persist-signals-to-brain.mjs) or the next rebuild deletes it — the same
//     silent-deletion bug that already bit stars, mentions, and the tested tools.
//   • `new` rows (have a source URL) → a stub in incoming/sentinel/ shaped to the promote contract
//     (identical to the crawler's), so they pass the SAME gate → promote path. No LLM anywhere.
//   • `unresolved` (name only) → listed in the report; Sentinel's resolver upgrades them over time.
//   • `tested` (hands-on trial verdicts) → `eval_score` on the rows of the same GitHub repository, written
//     into the note like the mention raise. Never a new row on its own; for a `new` tool, a passing trial
//     that the model check calls an agent component stands in for the 3 notes (CP143 Q21), and the stub
//     carries the trial's score. Rules: ingest/tested.mjs (CP143 T53).
//
//   node scripts/ingest-sentinel-feed.mjs                       # dry run against the newest feed
//   node scripts/ingest-sentinel-feed.mjs --feed <path> --apply
//   then: node scripts/persist-signals-to-brain.mjs --apply && node ingest/catalog.mjs
import { execFileSync } from "node:child_process";
import { readFileSync, writeFileSync, existsSync, mkdirSync, readdirSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { dirname, join } from "node:path";
import { slugify, toMarkdown } from "../ingest/crawl.mjs";
import { parseFrontmatter } from "../ingest/catalog.mjs";
import { planTested, fieldUpdates, setField, latestTrials, vouches } from "../ingest/tested.mjs";
import { typeOf, freeSlug, titleFor, licenceOf, readmeLine } from "../ingest/shelf.mjs";
import { creditRows } from "../ingest/credit.mjs";

const HERE = dirname(fileURLToPath(import.meta.url));
const ROOT = join(HERE, "..");
const CATALOG = join(ROOT, "catalog.json");
const FEED_DIR = join(ROOT, "..", "sentinel", "brain", "updates", "armory-feed");
const CLI_COMPAT = ["claude", "codex", "cursor", "gemini", "opencode"];

const argv = process.argv.slice(2);
const has = (f) => argv.includes(f);
const val = (f, d) => { const i = argv.indexOf(f); return i >= 0 && argv[i + 1] ? argv[i + 1] : d; };
// The contributing entity (docs/CONTRIBUTORS.md). Sentinel was the first; the next one passes --source <name>
// with its own --feed, and its rows carry the `<name>-feed` tag that the site shows as "Contributed by".
const SOURCE = slugify(val("--source", "sentinel"));
const LABEL = SOURCE.charAt(0).toUpperCase() + SOURCE.slice(1);
const INCOMING = join(ROOT, "incoming", SOURCE);

function newestFeed() {
  if (!existsSync(FEED_DIR)) return null;
  const f = readdirSync(FEED_DIR).filter((x) => /^20\d\d-\d\d-\d\d\.json$/.test(x)).sort().pop();
  return f ? join(FEED_DIR, f) : null;
}

const feedPath = val("--feed", SOURCE === "sentinel" ? newestFeed() : null);
if (!feedPath || !existsSync(feedPath)) {
  console.error("no feed found — run sentinel/access/emit_to_armory.py first, or pass --feed <path>");
  process.exit(1);
}
const feed = JSON.parse(readFileSync(feedPath, "utf-8"));
const cat = JSON.parse(readFileSync(CATALOG, "utf-8"));
// A mention reaches its repository's root row, never a folder or a same-slug row on another shelf; a repository
// with no root row joins the `new` candidates, where the intake gate decides (ingest/credit.mjs).
const { credited, fresh, moved } = creditRows(feed, cat.components);
feed.new = [...(feed.new || []), ...fresh];

// ── existing rows: raise `mentions` (never lower) ─────────────────────────────────────────────
let raised = 0, unchanged = 0, missing = 0;
for (const { entry: r, row } of credited) {
  if (!row) { missing++; continue; }
  const cur = typeof row.mentions === "number" ? row.mentions : 0;
  if (r.mentions > cur) {
    if (has("--apply")) {
      row.mentions = r.mentions;
      // Write the raise into the note itself, not only catalog.json: the catalog is rebuilt from the
      // markdown, and a rebuild that runs before persist-signals wipes a catalog-only raise (it did,
      // twice, in one night). Same edit persist-signals would make — done here so order cannot matter.
      const file = join(ROOT, "brain", row.path || "");
      if (row.path && existsSync(file)) {
        const src = readFileSync(file, "utf-8");
        const next = /^mentions:.*$/m.test(src)
          ? src.replace(/^mentions:.*$/m, `mentions: ${r.mentions}`)
          : src.replace(/\n---/, `\nmentions: ${r.mentions}\n---`);
        if (next !== src) writeFileSync(file, next);
      }
    }
    raised++;
  } else unchanged++;
}

// ── tested: trial verdicts → eval_score (and verified_at), latest trial wins ────────────────────
const { scored, unscored, unmatched } = planTested(cat.components, feed.tested);
const testedSet = [];
let testedSame = 0;
for (const [row, t] of scored) {
  const upd = fieldUpdates(row, t);
  if (!Object.keys(upd).length) { testedSame++; continue; }
  if (has("--apply")) {
    Object.assign(row, upd);
    // Into the note as well, for the same reason as the mention raise: the catalog is rebuilt from it.
    const file = join(ROOT, "brain", row.path || "");
    if (row.path && existsSync(file)) {
      let src = readFileSync(file, "utf-8");
      for (const [k, v] of Object.entries(upd)) src = setField(src, k, v);
      writeFileSync(file, src);
    }
  }
  testedSet.push(`${row.type}/${row.name} ← ${t.eval_score} (${t.date})`);
}

// ── new rows: stubs in the promote contract ───────────────────────────────────────────────────
const repoKey = (u) => { const m = String(u || "").match(/github\.com\/([^/\s#?]+)\/([^/\s#?]+)/i); return m ? `${m[1]}/${m[2].replace(/\.git$/i, "")}` : ""; };
// Shelf assignment: ingest/shelf.mjs (the repository's own description, deterministic, no LLM).
const today = new Date().toISOString().slice(0, 10);
// No floor by default (CP153, chairman checklist item 90, 10 Oct 2026): Armory is the superset of every tool a
// brain names, so a named tool with a repository gets a row however few stars or notes it has. The row carries
// its real stars and mentions and starts as `experimental`, so it ranks low until it earns more. A source that
// wants the old taste floor passes --min-stars 100 --min-mentions 3 (the crawler keeps its own, crawl-to-pr.mjs).
const MIN_STARS = Number(val("--min-stars", 0));
const MIN_MENTIONS = Number(val("--min-mentions", 1));
let stubs = 0, skipped = 0, belowFloor = 0, noRepo = 0;
const planned = [];
const trialFor = latestTrials(feed.tested); // CP143 Q21: a passing trial of an agent component stands in for the notes
const ruledOut = []; // passed a trial, but the model check does not call it an agent component
// A new row must point at a GitHub repo: that is where its stars/forks come from, and a row that can
// never earn a signal is a permanent husk (platform.openai.com, kimi.com, a marketing site). Rows with
// only a product URL stay in Sentinel's unresolved pile for the resolver to find the repo.
// A link to a folder or file names its repository: a row that pointed at the folder would hold no stars and take no
// later mention, because both belong to a repository's root row (ingest/credit.mjs).
const githubUrl = (r) => { const k = (r.urls || []).map(repoKey).find(Boolean); return k ? `https://github.com/${k}` : ""; };
// Unknown stars are not a pass: fetch them (one aliased GraphQL request for the whole feed) so the
// floor is applied to every candidate, not only the ones the resolver happened to score.
// The same request also brings the repo's own one-liner: "goose — cited by 4 notes" is provenance,
// not a description, and the note's `## Notes` already carries the provenance.
const unknown = [...new Set((feed.new || []).filter((r) => githubUrl(r)).map((r) => repoKey(githubUrl(r))))];
const fetched = new Map();
// ≤50 aliases per request: a 132-alias query came back empty and every stub silently fell back to
// "cited by N notes" as its description.
for (let i = 0; i < unknown.length; i += 50) {
  const slice = unknown.slice(i, i + 50);
  const q = `{\n${slice.map((k, j) => { const [o, n] = k.split("/"); return `a${j}: repository(owner:${JSON.stringify(o)}, name:${JSON.stringify(n)}) { stargazerCount description licenseInfo { spdxId } readme: object(expression:"HEAD:README.md") { ... on Blob { text } } }`; }).join("\n")}\n}`;
  let out = "";
  try { out = execFileSync("gh", ["api", "graphql", "-f", `query=${q}`], { encoding: "utf-8", maxBuffer: 16 * 1024 * 1024 }); }
  catch (e) { out = e && typeof e.stdout === "string" ? e.stdout : ""; }
  try { const d = JSON.parse(out).data || {}; slice.forEach((k, j) => { if (d[`a${j}`]) fetched.set(k, d[`a${j}`]); }); } catch { /* no answers → those rows stay unadmitted */ }
}
if (unknown.length && fetched.size === 0) console.warn("  ! GitHub answered nothing — descriptions will fall back to provenance; check `gh auth status`");
for (const r of feed.new || []) {
  const url = githubUrl(r);
  if (!url) { noRepo++; continue; }
  const stars = typeof r.stars === "number" ? r.stars : fetched.get(repoKey(url))?.stargazerCount;
  if (typeof stars !== "number" || stars < MIN_STARS) { belowFloor++; continue; }
  r.stars = stars;
  const trial = trialFor(url);
  const onTrial = r.mentions < MIN_MENTIONS;
  if (onTrial && !vouches(trial)) { belowFloor++; if (trial?.eval_score === 1) ruledOut.push(r.name); continue; }
  const own = slugify(repoKey(url) || r.name);
  // null: a row of this repository holds the slug already. Another repository's row holding it gives -2, -3.
  const slug = freeSlug(own, url, cat.components);
  if (!slug) { skipped++; continue; }
  const repo = fetched.get(repoKey(url));
  const about = (repo?.description || "").trim() || readmeLine(repo?.readme?.text, repoKey(url));
  const type = typeOf(r.name, url, repo?.description || ""); // never on the README: a paper's first line names what it studies
  const frontmatter = {
    name: slug, ...(titleFor(own, slug) ? { title: titleFor(own, slug) } : {}), type,
    description: about || `${r.name}: cited by ${r.mentions} practitioner note${r.mentions === 1 ? "" : "s"} in the Sentinel brain.`,
    source_repo: repoKey(url), source_url: url, license: licenceOf(repo?.licenseInfo?.spdxId), cli_compat: CLI_COMPAT,
    maturity: "experimental", stars: typeof r.stars === "number" ? r.stars : null, eval_score: trial ? trial.eval_score : null, mentions: r.mentions, verified_at: today,
    related: [], tags: [`${SOURCE}-feed`, type],
  };
  const body =
    `## What it is\n${frontmatter.description}\n\n## When to use it\nSee the source: ${url}\n\n` +
    `## How to install / invoke\nSee the source README: ${url}\n\n` +
    `## Notes\nContributed by ${LABEL} through the contributor feed (${onTrial ? "a passing hands-on trial" : "practitioner mentions"}), ${today}.`;
  const md = toMarkdown({ frontmatter, body });
  const back = parseFrontmatter(md); // roundtrip self-check, like the crawler
  if (back.name !== slug) { skipped++; continue; }
  planned.push({ slug, type, url, mentions: r.mentions, onTrial, taken: slug !== own ? own : null });
  if (has("--apply")) {
    mkdirSync(INCOMING, { recursive: true });
    const file = join(INCOMING, `${slug}.md`);
    if (!existsSync(file)) writeFileSync(file, md);
  }
  stubs++;
}

// --reset re-baselines the signal after a crediting-rule change: every row's mentions become exactly
// what the feed credits (null when it credits nothing), in catalog.json AND in the brain markdown —
// the persist script never blanks a value, so the markdown has to be reset here or the next rebuild
// brings the old numbers back. Monotone --apply stays the nightly path.
let reset = 0;
if (has("--reset") && has("--apply")) {
  // The same crediting as the raise above (ingest/credit.mjs): by row, not by name.
  const creditOf = new Map();
  for (const { entry, row } of credited) if (row) creditOf.set(row, Math.max(creditOf.get(row) ?? 0, entry.mentions));
  for (const c of cat.components || []) {
    const target = creditOf.has(c) ? creditOf.get(c) : null;
    if ((c.mentions ?? null) === target) continue;
    c.mentions = target;
    const file = join(ROOT, "brain", c.path);
    if (!existsSync(file)) continue;
    const src = readFileSync(file, "utf-8");
    const next = src.replace(/^mentions:.*$/m, `mentions: ${target == null ? "null" : target}`);
    if (next !== src) writeFileSync(file, next);
    reset++;
  }
}

if (has("--apply")) writeFileSync(CATALOG, JSON.stringify(cat, null, 2) + "\n");

console.log(`feed: ${feedPath}`);
if (has("--reset")) console.log(`reset → ${reset} rows re-baselined to the feed's URL-credited counts`);
console.log(`existing → mentions raised ${raised} · unchanged ${unchanged} · name-not-found ${missing}`);
for (const m of moved) console.log(`   ↪ ${m.tool}: credited to ${m.to ?? "no row yet (a new candidate: its repository has no root row)"}, not ${m.from ?? "an unknown row"}`);
console.log(`new → stubs ${has("--apply") ? "written" : "planned"} ${stubs} · skipped ${skipped} · below ${MIN_STARS}★ floor ${belowFloor} · no GitHub repo ${noRepo}`);
for (const p of planned.slice(0, 15)) console.log(`   + ${p.slug} (${p.type}, ${p.onTrial ? "passing trial" : `×${p.mentions}`}) ${p.url}${p.taken ? ` (${p.taken} is another repository's row)` : ""}`);
if (ruledOut.length) console.log(`   trial passed, no row (the model check does not call it an agent component): ${ruledOut.join(", ")}`);
console.log(`unresolved (name only, Sentinel will resolve): ${(feed.unresolved || []).length}`);
console.log(`tested → eval_score ${has("--apply") ? "set" : "to set"} on ${testedSet.length} rows · already recorded ${testedSame} · matched with no score ${unscored.length} · unmatched ${unmatched.length}`);
for (const s of testedSet) console.log(`   ✓ ${s}`);
for (const u of unscored) console.log(`   · ${u.tool}: no score to record (${u.rows.join(", ")})`);
for (const u of unmatched) console.log(`   ? ${u.tool} (${u.repo || "no repository"}): ${u.reason}`);
console.log(has("--apply")
  ? "\nAPPLIED. Now: node scripts/persist-signals-to-brain.mjs --apply && node ingest/catalog.mjs && node ingest/test-gate.mjs incoming/sentinel && node ingest/promote.mjs --from incoming/sentinel --to brain/components --apply"
  : "\nDRY RUN — nothing written. Re-run with --apply.");
