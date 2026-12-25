#!/usr/bin/env node
// Component adapter: topoteretes/awesome-ai-memory -> incoming/aimemory/
//
// Source: the curated "Awesome AI Memory" landscape — tools, frameworks,
//   optimizers and storage layers that give AI apps and agents memory.
//   The README holds several Markdown tables with the columns
//   Name | [Description] | URL | Open / Close | GitHub URL | Category | Storage.
//
// Why: the `memory` component category is thin; this is the single best curated
//   list of agent-memory systems (cognee, mem0, Zep, Letta/MemGPT, Graphiti, …)
//   and no existing crawler covers it.
//
// Pagination: none — one README fetch over https (raw.githubusercontent.com).
// Fallback: if the raw fetch is unreachable after 2 attempts, clones
//   https://github.com/topoteretes/awesome-ai-memory --depth 1 and reads README.md.
//
// OWNERSHIP: touches ONLY ingest/crawl-aimemory.mjs and incoming/aimemory/.
//   Does NOT edit brain/, catalog.json, package.json, or other incoming/ dirs.
//   Does NOT promote (stays in incoming/).
//
// Run:
//   node ingest/crawl-aimemory.mjs           # dry-run
//   node ingest/crawl-aimemory.mjs --apply   # write to incoming/aimemory/
import {
  mkdirSync, writeFileSync, existsSync, rmSync, readFileSync,
} from "node:fs";
import { join, dirname } from "node:path";
import { fileURLToPath } from "node:url";
import { execSync } from "node:child_process";
import { toMarkdown, slugify } from "./crawl.mjs";
import { parseFrontmatter } from "./catalog.mjs";

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..");
const INCOMING = join(ROOT, "incoming");
const VERIFIED_AT = "2026-12-07";
const SOURCE_NAME = "aimemory";
const SOURCE_REPO = "topoteretes/awesome-ai-memory";
const RAW_URL = `https://raw.githubusercontent.com/${SOURCE_REPO}/main/README.md`;
const FALLBACK_REPO = `https://github.com/${SOURCE_REPO}`;
const FALLBACK_DIR = "/tmp/eng-aimemory";
const TYPE = "memory";

// --- Shared helpers (mirrors crawl-smithery.mjs) -----------------------------

function uniqueName(base, seen) {
  let name = base || "untitled";
  if (!seen.has(name)) { seen.add(name); return name; }
  for (let n = 2; ; n++) {
    const cand = `${name}-${n}`;
    if (!seen.has(cand)) { seen.add(cand); return cand; }
  }
}

function resetDir(dir) {
  if (existsSync(dir)) rmSync(dir, { recursive: true, force: true });
  mkdirSync(dir, { recursive: true });
}

function oneLine(s) { return String(s || "").replace(/\s+/g, " ").trim(); }

function scrub(s) {
  return oneLine(s)
    .replace(/\/Users\/[^\s/]+(\/[^\s]*)?/g, "<path>")
    .replace(/\/home\/[^\s/]+(\/[^\s]*)?/g, "<path>")
    .replace(/\/root(\/[^\s]*)?/g, "<path>");
}

function extractGithubRepo(url) {
  const m = (url || "").match(/github\.com\/([^/]+\/[^/#? )]+)/);
  return m ? m[1].replace(/\.git$/, "") : "";
}

// --- Markdown pipe-table parsing ---------------------------------------------

function splitRow(line) {
  return line.trim().replace(/^\|/, "").replace(/\|$/, "").split("|").map((c) => c.trim());
}

// A separator row is the |---|---| line under a header.
function isSeparator(line) {
  return /^\s*\|?[\s:|-]+\|?\s*$/.test(line) && line.includes("-");
}

// Walk the README, header-aware: whenever a table header (a `|…|` row whose
// first cell is "Name" and which contains a "GitHub" column) appears, read its
// column names and then every following data row until the table ends.
function parseTables(markdown) {
  const lines = markdown.split(/\r?\n/);
  const records = [];
  let cols = null;
  for (const raw of lines) {
    const line = raw.trimEnd();
    if (!/^\s*\|/.test(line)) { cols = null; continue; } // left the table
    if (isSeparator(line)) continue;
    const cells = splitRow(line);
    const isHeader = /name/i.test(cells[0] || "") && cells.some((c) => /github/i.test(c));
    if (isHeader) { cols = cells.map((c) => c.toLowerCase()); continue; }
    if (!cols) continue;
    const row = {};
    cols.forEach((c, i) => { row[c] = cells[i] ?? ""; });
    const name = row["name"];
    if (!name) continue;
    records.push({
      name,
      description: row["description"] ?? "",
      url: row["url"] ?? "",
      github: row["github url"] ?? row["github"] ?? "",
      category: row["category"] ?? "",
      storage: row["storage"] ?? "",
      openClose: row["open / close"] ?? row["open/close"] ?? "",
    });
  }
  return records;
}

// --- Fetchers ----------------------------------------------------------------

async function fetchReadmeViaHttp() {
  let lastErr;
  for (let attempt = 1; attempt <= 2; attempt++) {
    try {
      const res = await fetch(RAW_URL, {
        headers: { "User-Agent": "component-crawler/1.0" },
        signal: AbortSignal.timeout(15000),
      });
      if (!res.ok) throw new Error(`HTTP ${res.status} from ${RAW_URL}`);
      return res.text();
    } catch (err) {
      lastErr = err;
      if (attempt < 2) console.warn(`[aimemory] fetch attempt ${attempt} failed: ${err.message} — retrying…`);
    }
  }
  throw lastErr;
}

function fetchReadmeViaGitHub() {
  console.warn("[aimemory] Falling back to GitHub clone of awesome-ai-memory…");
  if (existsSync(FALLBACK_DIR)) rmSync(FALLBACK_DIR, { recursive: true, force: true });
  execSync(`git clone --depth 1 ${FALLBACK_REPO} ${FALLBACK_DIR}`, { stdio: "pipe" });
  const readme = join(FALLBACK_DIR, "README.md");
  if (!existsSync(readme)) throw new Error("GitHub fallback: README.md not found in clone");
  return readFileSync(readme, "utf8");
}

// --- Adapter (follows the crawl-smithery.mjs contract) -----------------------

function aimemoryAdapter() {
  const seen = new Set();
  let usedFallback = false;

  return {
    name: SOURCE_NAME,
    type: TYPE,

    async fetch() {
      let markdown;
      try {
        markdown = await fetchReadmeViaHttp();
        console.log("[aimemory] fetched README over https");
      } catch (httpErr) {
        console.warn(`[aimemory] raw fetch unreachable: ${httpErr.message}`);
        try {
          markdown = fetchReadmeViaGitHub();
          usedFallback = true;
        } catch (fbErr) {
          throw new Error(`awesome-ai-memory unreachable — http: ${httpErr.message} | github: ${fbErr.message}`);
        }
      }
      const records = parseTables(markdown);
      // Keep only rows anchored to a real source (a GitHub repo or a homepage URL),
      // so no husk-only rows slip through the behavioral gate.
      const anchored = records.filter((r) => extractGithubRepo(r.github) || /^https?:\/\//.test(r.url));
      console.log(`[aimemory] parsed ${records.length} rows, ${anchored.length} anchored to a source`);
      // The README lists most tools twice: in one overview table with no descriptions, then by section.
      // One tool is one stub, and the row with a description wins.
      const unique = new Map();
      for (const r of anchored) {
        const key = `${slugify(r.name)}|${(extractGithubRepo(r.github) || r.url).toLowerCase()}`;
        const held = unique.get(key);
        if (!held || (!held.description && r.description)) unique.set(key, r);
      }
      return [...unique.values()];
    },

    toComponent(rec) {
      const displayName = scrub(rec.name);
      const base = slugify(displayName);
      const uname = uniqueName(base, seen);

      const sourceRepo = extractGithubRepo(rec.github);
      const sourceUrl = /^https?:\/\//.test(rec.url)
        ? rec.url.trim()
        : (sourceRepo ? `https://github.com/${sourceRepo}` : "");

      const category = scrub(rec.category) || "Memory Tool";
      const storage = scrub(rec.storage);
      const openClose = scrub(rec.openClose);

      // Prefer the curated description; otherwise synthesise an informative one
      // so the entry is never a bare husk.
      let desc = scrub(rec.description);
      if (!desc) {
        const bits = [`${displayName} — an AI/agent ${category.toLowerCase()}`];
        if (storage) bits.push(`backed by ${storage.toLowerCase()} storage`);
        if (openClose) bits.push(`(${openClose.toLowerCase()})`);
        desc = `${bits.join(" ")}.`;
      }
      desc = desc.slice(0, 300);

      const tags = ["awesome-ai-memory", "memory", slugify(category) || "memory-tool"];
      for (const s of storage.split(",").map((x) => slugify(x.trim())).filter(Boolean)) {
        if (!tags.includes(s)) tags.push(s);
      }

      return {
        frontmatter: {
          name: uname,
          type: TYPE,
          description: desc,
          source_repo: sourceRepo,
          source_url: sourceUrl,
          license: "unknown",
          cli_compat: ["claude", "cursor", "codex", "opencode", "gemini"],
          maturity: "experimental",
          stars: null,
          eval_score: null,
          verified_at: VERIFIED_AT,
          related: [],
          tags,
        },
        body:
          `## What it is\n${desc}\n\n` +
          `## When to use it\nReach for ${displayName} when an agent or app needs ` +
          `persistent memory${storage ? ` over ${storage.toLowerCase()} storage` : ""} ` +
          `(category: ${category}).\n\n` +
          `## How to install / invoke\nSee ${sourceUrl || "the source repo"} for setup and the memory API.\n\n` +
          `## Notes\nListed in [\`${SOURCE_REPO}\`](https://github.com/${SOURCE_REPO})` +
          `${usedFallback ? " (through a GitHub clone)" : ""}.`,
      };
    },
  };
}

// --- runCollection (mirrors crawl-smithery.mjs) ------------------------------

async function runCollection(adapter, { dryRun = true, outDir = INCOMING, log = console.log } = {}) {
  const items = await adapter.fetch();
  const dir = join(outDir, adapter.name);
  if (!dryRun && items.length > 0) resetDir(dir); // nothing parsed: keep the earlier stubs, main() exits 1
  const written = [];
  for (const item of items) {
    const { frontmatter, body } = adapter.toComponent(item);
    const file = join(dir, `${frontmatter.name}.md`);
    const md = toMarkdown({ frontmatter, body });
    // Self-validate every stub against the catalog parser before writing.
    const fm = parseFrontmatter(md);
    if (fm.name !== frontmatter.name) {
      throw new Error(`name roundtrip mismatch for ${file}: ${fm.name} != ${frontmatter.name}`);
    }
    if (!dryRun) writeFileSync(file, md);
    written.push({ file, frontmatter, md });
  }
  log(`${dryRun ? "[dry-run] " : ""}${adapter.name}: ${written.length} stub(s) -> incoming/${adapter.name}/`);
  return written;
}

// --- CLI ---------------------------------------------------------------------

async function main(argv) {
  const args = argv.slice(2);
  const dryRun = !args.includes("--apply");
  try {
    const adapter = aimemoryAdapter();
    const written = await runCollection(adapter, { dryRun });
    if (written.length === 0) {
      console.error("[aimemory] No stubs produced — check source availability.");
      process.exit(1);
    }
    console.log(`[aimemory] sample: ${written[0].frontmatter.name}`);
  } catch (err) {
    console.error(`[aimemory] FATAL: ${err.message}`);
    process.exit(1);
  }
}

if (import.meta.url === `file://${process.argv[1]}`) main(process.argv);
