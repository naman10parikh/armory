#!/usr/bin/env node
// backfill-stars.mjs — fill in the star counts we never fetched.
//
// 80% of the catalog is unranked, and 95% of those rows point at a GitHub repo whose star count is
// public — we simply never asked for it. This asks, in bulk: GitHub's GraphQL API lets one request
// alias many repository() lookups, and the whole batch costs ONE rate-limit point. So ~44k repos is
// ~440 points against a 5,000/hour budget — minutes, not hours, and free.
//
// It now asks for THREE fields in that same request, at the same cost (verified: a 2-repo query
// selecting all three still reported `rateLimit { cost: 1 }`):
//   • stargazerCount → `stars`      — a ranking signal
//   • forkCount      → `forks`      — a ranking signal (someone copied it, not just bookmarked it)
//   • pushedAt       → `pushed_at`  — NOT a signal. Metadata: it breaks ties and raises a Stale flag.
// Adding fields to an aliased query is a field-list edit, not a new request, so the extra coverage is
// free. See docs/FORMULA-AUDIT.md §3.1.
//
// Counts move, so an answered row is not asked once and frozen (CP143). Each run also re-asks a
// ROTATING SLICE of every repository it has already answered: the repos are split into --rotate N
// slices (default 7) by a stable hash of owner/repo, and a run re-asks the slice the read log shows was
// read longest ago. A skipped night, or two runs in one day, therefore never leaves a slice behind:
// every repository is re-asked once every N runs, and a nightly run costs about
// (repos ÷ N) ÷ 100 points: ~78 for the 54,340 repositories of 26 September 2026 at N = 7, inside the
// 1,000 points an hour the Actions token gets (5,000 for a user token). A run stops asking when fewer
// than 200 points are left in the hour, and the unasked repositories wait for the next run.
//
// Read-only against GitHub. Dry-run by default. Uses the `gh` CLI's existing auth (no token here).
//
//   node scripts/backfill-stars.mjs                 # dry run, whole backlog
//   node scripts/backfill-stars.mjs --limit 500     # sample first (recommended)
//   node scripts/backfill-stars.mjs --apply         # write stars/forks/pushed_at into catalog.json
//
import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { execFileSync } from "node:child_process";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const HERE = dirname(fileURLToPath(import.meta.url));
const CATALOG = join(HERE, "..", "catalog.json");
const BATCH = 100; // repos per GraphQL request — one rate-limit point regardless

const argv = process.argv.slice(2);
const has = (f) => argv.includes(f);
const val = (f, d) => { const i = argv.indexOf(f); return i >= 0 && argv[i + 1] ? argv[i + 1] : d; };

if (has("--help")) {
  console.log(`backfill-stars — fetch the GitHub stars, forks and last-push date we never fetched

  --limit N   only process the first N repos (sample before committing to a full run)
  --apply     write stars + forks + pushed_at into catalog.json (default: dry run, writes nothing)
  --refresh   re-ask repos whose recorded answer was zero/absent
  --rotate N  also re-ask 1/N of the answered repos, the slice read longest ago (default 7; 0 = off)
  --help

Dry run prints what it would fill in. Requires the \`gh\` CLI to be logged in.`);
  process.exit(0);
}

/** owner/repo from any github URL, or null. Strips .git, refs, and deep paths. */
function repoKey(url) {
  const m = String(url || "").match(/github\.com\/([^/\s#?]+)\/([^/\s#?]+)/i);
  if (!m) return null;
  const owner = m[1];
  const repo = m[2].replace(/\.git$/i, "");
  if (!owner || !repo || owner === "sponsors" || owner === "orgs") return null;
  return `${owner}/${repo}`;
}

/** One GraphQL request covering up to BATCH repos. Returns Map<key, {stars, forks, pushedAt}>. */
function fetchBatch(keys) {
  const fields = keys
    .map((k, i) => {
      const [owner, name] = k.split("/");
      return `  a${i}: repository(owner: ${JSON.stringify(owner)}, name: ${JSON.stringify(name)}) { nameWithOwner stargazerCount forkCount pushedAt }`;
    })
    .join("\n");
  const query = `{\n${fields}\n  rateLimit { cost remaining }\n}`;
  let out;
  try {
    out = execFileSync("gh", ["api", "graphql", "-f", `query=${query}`], {
      encoding: "utf-8",
      maxBuffer: 32 * 1024 * 1024,
    });
  } catch (err) {
    // A dead repo in the batch (renamed, deleted, gone private) makes GitHub return errors alongside
    // the GOOD rows, and `gh` exits non-zero on any error. The payload is still on stdout, so parse
    // it rather than throwing away 99 good answers because 1 repo vanished.
    out = err && typeof err.stdout === "string" ? err.stdout : "";
    if (!out) {
      console.warn(`  ! batch dropped (${keys.length} repos): ${String(err?.message || err).slice(0, 100)}`);
      return { found: new Map(), cost: 0, remaining: null };
    }
  }
  let parsed;
  try { parsed = JSON.parse(out); } catch { return { found: new Map(), cost: 0, remaining: null }; }
  const data = parsed.data || {};
  const found = new Map();
  keys.forEach((k, i) => {
    const node = data[`a${i}`];
    // null = repo deleted, renamed, or private now. Not an error — just nothing to record.
    if (node && typeof node.stargazerCount === "number") {
      found.set(k, {
        stars: node.stargazerCount,
        forks: typeof node.forkCount === "number" ? node.forkCount : null,
        pushedAt: typeof node.pushedAt === "string" ? node.pushedAt : null,
      });
    }
  });
  return { found, cost: data.rateLimit?.cost ?? 0, remaining: data.rateLimit?.remaining ?? null };
}

const cat = JSON.parse(readFileSync(CATALOG, "utf-8"));
const components = cat.components || [];

// Only rows that ARE a repo get that repo's stars. A row pointing at a file INSIDE a repo (a rule,
// a skill, a sub-agent) has not earned the repo's stars — 1,643 entries inside one 30k-star repo do
// not each have 30k stars, and an inherited number would outrank tools that earned their own. Those
// rows stay honestly blank until they get a signal of their own.
const isRepoRoot = (u) => /^https?:\/\/(www\.)?github\.com\/[^/]+\/[^/#?]+\/?$/i.test(String(u || "").trim());
// "Asked already" means the field holds a NUMBER — including 0. Recording an honest zero is what
// stops the nightly re-asking ~30k repos that genuinely have no stars, every single night.
// `--refresh` re-asks everything, for the occasional full refresh as counts move.
const answered = (v) => typeof v === "number" && (v > 0 || !has("--refresh"));
// A row is only fully asked once it carries BOTH numbers. Every row filled by an earlier stars-only
// run therefore comes back around exactly once, for its forks and its push date — and then stops.
// The rotation: a stable FNV-1a hash of owner/repo picks each repository's slice, so slices stay the
// same size and the same repository keeps its night as rows are added.
const ROTATE = Math.max(0, Math.floor(Number(val("--rotate", 7)) || 0));
// The read log (brain/lookup/github-reads.json) says which slice each run read. Entries written before it
// carried `slice` read the slice of their UTC day number mod 7; a full read covered every slice. A run that
// did not get through its slice records `slice: null` and counts for none.
const LOG = join(HERE, "..", "brain", "lookup", "github-reads.json");
const log = existsSync(LOG) ? JSON.parse(readFileSync(LOG, "utf8")) : { reads: [] };
const lastRead = new Array(ROTATE).fill(-1); // slice → place in the log of its newest read; -1 = never
log.reads.forEach((r, at) => {
  if (r.slice === null) return;
  if (r.repos >= 0.9 * r.of) lastRead.fill(at);
  else if (r.slice === undefined) { if (ROTATE === 7) lastRead[Math.floor(Date.parse(r.date) / 86_400_000) % 7] = at; }
  else if (r.rotate === ROTATE) lastRead[r.slice] = at;
});
const SLICE = ROTATE > 0 ? lastRead.indexOf(Math.min(...lastRead)) : -1;
const fnv = (text) => {
  let h = 0x811c9dc5;
  for (let i = 0; i < text.length; i += 1) h = Math.imul(h ^ text.charCodeAt(i), 0x01000193) >>> 0;
  return h;
};
const inSlice = (k) => ROTATE > 0 && fnv(k.toLowerCase()) % ROTATE === SLICE;

let needing = 0, rotating = 0;
const needKeys = new Set();
const byRepo = new Map();
const roots = new Set(); // every repository root in the catalog, for the read log below
for (const c of components) {
  const url = c.source_url || c.source_repo;
  const k = repoKey(url);
  if (!k || !isRepoRoot(url)) continue;
  roots.add(k);
  const need = !(answered(c.stars) && answered(c.forks));
  if (!need && !inSlice(k)) continue;
  if (need) { needing++; needKeys.add(k); } else rotating++;
  if (!byRepo.has(k)) byRepo.set(k, []);
  byRepo.get(k).push(c);
}

// Rows missing a number first; the rotation's re-asks after them.
let keys = [...byRepo.keys()].sort((a, b) => Number(needKeys.has(b)) - Number(needKeys.has(a)));
const limit = Number(val("--limit", 0));
if (limit > 0) keys = keys.slice(0, limit);

console.log(`catalog          : ${components.length.toLocaleString()} components`);
console.log(`missing a field  : ${needing.toLocaleString()} rows (stars, forks or both)`);
console.log(ROTATE > 0
  ? `rotation         : slice ${SLICE + 1} of ${ROTATE} (read longest ago) · ${rotating.toLocaleString()} answered rows re-asked · every repository is re-asked once every ${ROTATE} runs`
  : "rotation         : off (--rotate 0)");
console.log(`unique repos     : ${byRepo.size.toLocaleString()}${limit ? ` (sampling ${keys.length.toLocaleString()})` : ""}`);
console.log(`plan             : ${Math.ceil(keys.length / BATCH).toLocaleString()} GraphQL requests @ ~1 rate-limit point each\n`);

const answers = new Map();
let cost = 0, remaining = null;
const FLOOR = 200; // points left in the hour below which a run stops asking
for (let i = 0; i < keys.length; i += BATCH) {
  if (remaining != null && remaining < FLOOR) {
    process.stdout.write(`\n  stopped: ${remaining} points left this hour, under the ${FLOOR} floor; ${(keys.length - i).toLocaleString()} repos wait for the next run`);
    break;
  }
  const slice = keys.slice(i, i + BATCH);
  const res = fetchBatch(slice);
  for (const [k, v] of res.found) answers.set(k, v);
  cost += res.cost;
  if (res.remaining != null) remaining = res.remaining;
  const done = Math.min(i + BATCH, keys.length);
  process.stdout.write(`\r  fetched ${done.toLocaleString()}/${keys.length.toLocaleString()} repos · ${answers.size.toLocaleString()} found · ${cost} points used${remaining != null ? ` · ${remaining} left this hour` : ""}   `);
}
process.stdout.write("\n\n");

const withField = (f) => components.filter((c) => typeof c[f] === "number" && c[f] > 0).length;
const withPushed = () => components.filter((c) => typeof c.pushed_at === "string" && c.pushed_at).length;
const had = { stars: withField("stars"), forks: withField("forks"), pushed_at: withPushed() };

// Apply to every component sharing a repo (a repo with 12 skills in it lights up all 12).
let rowsFilled = 0, withStars = 0, withForks = 0, withPush = 0;
let starsSet = 0, forksSet = 0, pushSet = 0, pushKept = 0;
for (const [k, cs] of byRepo) {
  const a = answers.get(k);
  if (a == null) continue;              // repo never answered — leave it unasked, try again next run
  if (a.stars > 0) withStars++;
  if (a.forks > 0) withForks++;
  if (a.pushedAt) withPush++;
  // Write the zero too. It is a real answer ("nobody has starred this"), not a missing one, and the
  // ranking still treats 0 as no signal — so the row stays honestly unranked either way.
  for (const c of cs) {
    c.stars = a.stars; starsSet++;
    if (a.forks != null) { c.forks = a.forks; forksSet++; }
    // pushed_at only ever moves FORWARD. Another source (a per-file commit backfill, a manual note)
    // may already have written a later date; a repo-level answer must not walk it backwards.
    if (a.pushedAt) {
      const prev = Date.parse(c.pushed_at);
      if (!Number.isFinite(prev) || Date.parse(a.pushedAt) > prev) { c.pushed_at = a.pushedAt; pushSet++; }
      else pushKept++;
    }
    rowsFilled++;
  }
}

// A dry run mutates the in-memory copy only, so these before → after counts are the same projection
// either way; --apply is the only thing that puts them on disk.
const arrow = (field, now) => `${had[field].toLocaleString()} → ${now.toLocaleString()}`;
console.log(`repos answered   : ${answers.size.toLocaleString()} of ${keys.length.toLocaleString()} asked`);
console.log(`  with >0 stars  : ${withStars.toLocaleString()}`);
console.log(`  with >0 forks  : ${withForks.toLocaleString()}`);
console.log(`  with pushed_at : ${withPush.toLocaleString()}`);
console.log(`rows touched     : ${rowsFilled.toLocaleString()}`);
console.log(`  stars   writes : ${starsSet.toLocaleString()}   rows with >0 stars : ${arrow("stars", withField("stars"))}`);
console.log(`  forks   writes : ${forksSet.toLocaleString()}   rows with >0 forks : ${arrow("forks", withField("forks"))}`);
console.log(`  pushed_at writes: ${pushSet.toLocaleString()}  rows with pushed_at: ${arrow("pushed_at", withPushed())}${pushKept ? `  (kept a newer existing date on ${pushKept.toLocaleString()} rows)` : ""}`);
console.log(`rate limit used  : ${cost} points${remaining != null ? ` (${remaining} remaining this hour)` : ""}`);

if (!has("--apply")) {
  console.log(`\nDRY RUN — nothing written. Re-run with --apply to save into catalog.json.`);
} else {
  writeFileSync(CATALOG, JSON.stringify(cat, null, 2) + "\n");
  console.log(`\nWROTE ${CATALOG}`);
  // The read log (brain/lookup/github-reads.json): the site says how old the GitHub figures are from it,
  // since a row does not carry the date its numbers were read (CP138 T23).
  if (answers.size > 0) {
    // A sample, or a run that got answers for under half of what it planned, did not read its slice.
    const readSlice = ROTATE > 0 && !(limit > 0) && answers.size >= keys.length / 2;
    log.reads.push({ date: new Date().toISOString().slice(0, 10), repos: answers.size, of: roots.size, slice: readSlice ? SLICE : null, rotate: ROTATE });
    writeFileSync(LOG, JSON.stringify(log, null, 2) + "\n");
    console.log(`WROTE ${LOG}`);
  }
  // catalog.json is DERIVED from brain/components/**/*.md. Skipping this step means the next
  // `node ingest/catalog.mjs` silently deletes everything just written — it has happened three times.
  console.log(`Next: node scripts/persist-signals-to-brain.mjs --apply   (or the next rebuild deletes this)`);
  console.log(`Then : re-run the leaderboard/API — the score recomputes from catalog.json automatically.`);
}
