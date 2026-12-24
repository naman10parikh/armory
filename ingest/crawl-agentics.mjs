#!/usr/bin/env node
// Component AGENTICS crawler. Reads githubnext/agentics, GitHub's own collection of GitHub Agentic
// Workflows (markdown workflows that run a coding agent inside GitHub Actions through `gh aw`),
// and emits one `workflows` stub per workflow into incoming/agentics/.
//
// Each workflow is workflows/<id>.md (frontmatter: trigger, permissions, safe outputs) with a
// page at docs/<id>.md (title, tagline, summary). Files that only `redirect:` to a renamed
// workflow are skipped, as is workflows/shared/ (import fragments, not workflows).
// `stars` stays null: the repository's count is not any single workflow's.
//
// Run:
//   node ingest/crawl-agentics.mjs           # dry-run
//   node ingest/crawl-agentics.mjs --apply   # write to incoming/agentics/
import {
  mkdirSync, mkdtempSync, writeFileSync, existsSync, rmSync, readdirSync, readFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { join, dirname } from "node:path";
import { fileURLToPath } from "node:url";
import { execFileSync } from "node:child_process";
import { toMarkdown, slugify } from "./crawl.mjs";
import { parseFrontmatter } from "./catalog.mjs";

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..");
const INCOMING = join(ROOT, "incoming");
const VERIFIED_AT = "2026-12-24";
const SOURCE_NAME = "agentics";
const REPO = "githubnext/agentics";
const REPO_URL = `https://github.com/${REPO}`;
const LICENSE = "MIT";
const DESC_MAX = 300;

// --- Shared helpers (mirrors crawl-smithery.mjs) -----------------------------

function resetDir(dir) {
  if (existsSync(dir)) rmSync(dir, { recursive: true, force: true });
  mkdirSync(dir, { recursive: true });
}

function scrub(s) {
  return String(s || "")
    .replace(/\s+/g, " ")
    .trim()
    .replace(/\/Users\/[^\s/]+(\/[^\s]*)?/g, "<path>")
    .replace(/\/home\/[^\s/]+(\/[^\s]*)?/g, "<path>")
    .replace(/\/root(\/[^\s]*)?/g, "<path>");
}

// Cut at a word boundary, so a long description never ends mid-word.
function clip(s, max) {
  if (s.length <= max) return s;
  return `${s.slice(0, max - 1).replace(/\s+\S*$/, "")}…`;
}

// --- Readers -----------------------------------------------------------------

// Markdown links and bold become plain text; the docs link to paths relative to their own folder.
function plain(s) {
  return scrub(s.replace(/\[([^\]]+)\]\([^)]*\)/g, "$1").replace(/\*\*/g, ""));
}

// docs/<id>.md opens with `# <emoji> Title`, a `>` pointer, a bold tagline (some have none), then the summary.
function readDoc(text) {
  const intro = text.split(/^## /m)[0].split(/\r?\n\s*\r?\n/).map((p) => p.trim()).filter(Boolean);
  const title = intro.find((p) => p.startsWith("# "))?.slice(2).replace(/^[^\p{L}\p{N}]+/u, "") || "";
  const prose = intro.filter((p) => !/^[#>]/.test(p));
  const tagline = prose.find((p) => /^\*\*[^*]+\*\*$/.test(p)) || "";
  return {
    title: plain(title),
    tagline: plain(tagline),
    summary: prose.filter((p) => p !== tagline).map(plain).join(" "),
  };
}

// Event names under the workflow's `on:` key (`on: daily`, or one indented key per event).
const TRIGGER_OPTIONS = new Set([
  "bots", "github-app", "github-token", "permissions", "reaction", "roles", "skip-bots",
  "skip-if-match", "skip-if-no-match", "skip-roles", "status-comment", "steps", "stop-after",
]);
function readTriggers(frontmatter) {
  const lines = frontmatter.split(/\r?\n/);
  const at = lines.findIndex((l) => /^on:/.test(l));
  if (at === -1) return [];
  const inline = lines[at].slice(3).replace(/#.*/, "").trim();
  if (inline) return [inline];
  const events = [];
  for (const line of lines.slice(at + 1)) {
    if (/^\S/.test(line)) break;
    const m = /^ {2}([a-z_-]+):/.exec(line);
    if (m && !TRIGGER_OPTIONS.has(m[1])) events.push(m[1]);
  }
  return events;
}

// The engine a workflow pins (`engine: x`, or `engine:` with an indented `id: x`); "" when it leaves the choice open.
function readEngine(frontmatter) {
  return /^engine:[ \t]*(?:\r?\n[ \t]+id:[ \t]*)?([a-z]+)/m.exec(frontmatter)?.[1] || "";
}

// --- Adapter -----------------------------------------------------------------

function agenticsAdapter() {
  return {
    name: SOURCE_NAME,

    async fetch() {
      const tmp = mkdtempSync(join(tmpdir(), "agentics-"));
      try {
        execFileSync("git", ["clone", "--quiet", "--depth", "1", REPO_URL, tmp], { stdio: "pipe" });
        const ids = readdirSync(join(tmp, "workflows")).sort()
          .filter((f) => f.endsWith(".md")).map((f) => f.slice(0, -3));
        const kept = [];
        for (const id of ids) {
          const raw = readFileSync(join(tmp, "workflows", `${id}.md`), "utf8");
          const frontmatter = /^---\r?\n([\s\S]*?)\r?\n---/.exec(raw)?.[1] || "";
          if (/^redirect:/m.test(frontmatter)) continue;
          const docPath = join(tmp, "docs", `${id}.md`);
          const rec = {
            id,
            triggers: readTriggers(frontmatter),
            engine: readEngine(frontmatter),
            ...readDoc(existsSync(docPath) ? readFileSync(docPath, "utf8") : ""),
          };
          if (!rec.title || !rec.summary || !rec.triggers.length) {
            throw new Error(`unreadable workflow: ${id} (title, summary or trigger missing)`);
          }
          kept.push(rec);
        }
        console.log(`[${SOURCE_NAME}] ${ids.length} files, ${kept.length} workflows (${ids.length - kept.length} redirects skipped)`);
        return kept;
      } finally {
        rmSync(tmp, { recursive: true, force: true });
      }
    },

    toComponent(rec) {
      const url = `${REPO_URL}/blob/main/workflows/${rec.id}.md`;
      const tagline = rec.tagline && ` ${rec.tagline}${/[.?!]$/.test(rec.tagline) ? "" : "."}`;
      return {
        frontmatter: {
          name: slugify(`agentics-${rec.id}`),
          type: "workflows",
          description: clip(`${rec.title}.${tagline} ${rec.summary}`, DESC_MAX),
          source_repo: REPO,
          source_url: url,
          license: LICENSE,
          // The gh-aw engines that are also harnesses here (its Gemini engine is deprecated).
          cli_compat: ["claude", "codex"],
          maturity: "beta",
          stars: null,
          eval_score: null,
          verified_at: VERIFIED_AT,
          related: [],
          tags: ["workflows", "github-actions", "gh-aw", "agentic-workflows"],
        },
        body:
          `## What it is\n${rec.title}.${tagline}\n\n${rec.summary}\n\n` +
          `## When to use it\nTo run this as a coding agent inside GitHub Actions. ` +
          `Triggers: ${rec.triggers.map((t) => `\`${t}\``).join(", ")}.\n\n` +
          `## How to install / invoke\n\`\`\`bash\ngh extension install github/gh-aw\n` +
          `gh aw add-wizard ${REPO}/${rec.id}\n\`\`\`\n\n` +
          `Configuration is on the [workflow's page](${REPO_URL}/blob/main/docs/${rec.id}.md).\n\n` +
          `## Notes\nFrom ${REPO}, GitHub Next's sample family of GitHub Agentic Workflows. ` +
          `Read the workflow's permissions and safe outputs before enabling it on a repository.` +
          `${rec.engine ? ` Ships set to the \`${rec.engine}\` engine; change \`engine:\` to use another.` : ""}`,
      };
    },
  };
}

// --- runCollection (mirrors crawl-smithery.mjs) ------------------------------

async function runCollection(adapter, { dryRun = true, outDir = INCOMING, log = console.log } = {}) {
  const items = await adapter.fetch();
  const dir = join(outDir, adapter.name);
  if (!dryRun) resetDir(dir);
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
  const dryRun = !argv.slice(2).includes("--apply");
  try {
    const written = await runCollection(agenticsAdapter(), { dryRun });
    if (written.length === 0) throw new Error("no stubs produced; check the source layout");
    console.log(`[${SOURCE_NAME}] sample: ${written[0].frontmatter.name}`);
  } catch (err) {
    console.error(`[${SOURCE_NAME}] FATAL: ${err.message}`);
    process.exit(1);
  }
}

if (import.meta.url === `file://${process.argv[1]}`) main(process.argv);
