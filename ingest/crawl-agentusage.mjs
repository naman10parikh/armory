#!/usr/bin/env node
// Component AGENT-USAGE crawler. Curated list of the CODING-AGENT USAGE / COST /
// SESSION observability tools — the layer that watches what a coding agent harness
// (Claude Code, Codex CLI, Gemini CLI, OpenCode, Cursor Agent, ...) actually DID:
// how many tokens it burned, what it cost, how close it is to a plan's rate limit,
// which API calls and tool calls it made, and what each session's transcript was.
// Three tiers: usage & cost trackers (token / spend / rate-limit meters), telemetry
// & request tracing (OpenTelemetry pipelines and raw API-call recorders for an agent
// CLI), and session-history / transcript viewers (browse, search, publish, and
// analyze past agent sessions). `observability` (the thinnest category) holds
// LLM-app tracing platforms (Langfuse, LangSmith, Helicone) and statuslines, but
// none of these harness-side usage/session tools; every repo below was checked
// ABSENT from catalog.json (one-repository-one-row) before inclusion.
// Zero network calls — records are embedded for determinism.
//
// Run:
//   node ingest/crawl-agentusage.mjs           # dry-run
//   node ingest/crawl-agentusage.mjs --apply   # write to incoming/agentusage/
import { mkdirSync, writeFileSync, existsSync, rmSync } from "node:fs";
import { join, dirname } from "node:path";
import { fileURLToPath } from "node:url";
import { toMarkdown, slugify } from "./crawl.mjs";
import { parseFrontmatter } from "./catalog.mjs";

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..");
const INCOMING = join(ROOT, "incoming");
const VERIFIED_AT = "2026-12-21";
const SOURCE_NAME = "agentusage";

// --- Shared helpers (mirrors crawl-mlmonitoring.mjs) -------------------------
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

function scrub(s) {
  return String(s || "")
    .replace(/\s+/g, " ")
    .trim()
    .replace(/\/Users\/[^\s/]+(\/[^\s]*)?/g, "<path>")
    .replace(/\/home\/[^\s/]+(\/[^\s]*)?/g, "<path>")
    .replace(/\/root(\/[^\s]*)?/g, "<path>");
}

// --- Curated records ---------------------------------------------------------
// Each record: { title, repo ("owner/repo"), url, description, license, tier,
// tags }. Every repo was resolved on github.com on VERIFIED_AT; descriptions and
// licenses follow the repo's own page (`unknown` where no license is published).
// One repo moved (claude-code-history-viewer -> omnilogue): the current home is used.
// claude-trace lives inside the badlogic/lemmy monorepo; the url points at its app.

const records = [
  // --- Tier 1: usage & cost trackers ------------------------------------------
  {
    title: "CodexBar",
    repo: "steipete/CodexBar",
    url: "https://github.com/steipete/CodexBar",
    description: "A macOS menu-bar app that shows live usage stats and rate-limit headroom for OpenAI Codex and Claude Code subscriptions without having to log in to each provider's dashboard.",
    license: "MIT",
    tier: "usage",
    tags: ["menu-bar", "rate-limits", "codex", "claude-code"],
  },
  {
    title: "tokscale",
    repo: "junhoyeo/tokscale",
    url: "https://github.com/junhoyeo/tokscale",
    description: "A terminal tool that tracks token usage and cost across multiple AI coding agents from their local session logs, with per-model and per-day breakdowns and an optional global leaderboard.",
    license: "MIT",
    tier: "usage",
    tags: ["token-usage", "cost", "multi-agent", "terminal"],
  },
  {
    title: "Sniffly",
    repo: "chiphuyen/sniffly",
    url: "https://github.com/chiphuyen/sniffly",
    description: "A local Claude Code dashboard that reads session logs to show usage stats, error analysis (where and why the agent fails), and message history, with a sharable read-only view of the dashboard.",
    license: "MIT",
    tier: "usage",
    tags: ["dashboard", "error-analysis", "usage-stats", "claude-code"],
  },

  // --- Tier 2: telemetry & request tracing ------------------------------------
  {
    title: "claude-code-otel",
    repo: "ColeMurray/claude-code-otel",
    url: "https://github.com/ColeMurray/claude-code-otel",
    description: "An observability stack for monitoring Claude Code usage, performance, and costs: it collects Claude Code's OpenTelemetry metrics and events through an OTel Collector into Prometheus and Loki and ships ready-made Grafana dashboards.",
    license: "MIT",
    tier: "telemetry",
    tags: ["opentelemetry", "grafana", "prometheus", "cost-tracking"],
  },
  {
    title: "Claude Code Monitoring Guide",
    repo: "anthropics/claude-code-monitoring-guide",
    url: "https://github.com/anthropics/claude-code-monitoring-guide",
    description: "A walkthrough from Anthropic for setting up Claude Code telemetry, measuring costs, tracking productivity, and calculating ROI for Claude Code adoption across an individual or an engineering organization.",
    license: "unknown",
    tier: "telemetry",
    tags: ["telemetry", "roi", "cost-measurement", "guide"],
  },
  {
    title: "claude-trace",
    repo: "badlogic/lemmy",
    url: "https://github.com/badlogic/lemmy/tree/main/apps/claude-trace",
    description: "A recorder that wraps Claude Code and logs every API request and response it makes, including hidden system prompts, tool definitions, and token usage, into a self-contained HTML report for inspection.",
    license: "unknown",
    tier: "telemetry",
    tags: ["request-tracing", "api-logging", "system-prompts", "html-report"],
  },

  // --- Tier 3: session history & transcript viewers ---------------------------
  {
    title: "claude-code-log",
    repo: "daaain/claude-code-log",
    url: "https://github.com/daaain/claude-code-log",
    description: "A Python CLI that converts Claude Code transcript JSONL files into readable HTML or Markdown, with per-project session indexes, token-usage summaries, and date filtering.",
    license: "MIT",
    tier: "sessions",
    tags: ["transcripts", "jsonl", "html-export", "cli"],
  },
  {
    title: "claude-code-transcripts",
    repo: "simonw/claude-code-transcripts",
    url: "https://github.com/simonw/claude-code-transcripts",
    description: "Tools for publishing Claude Code session transcripts: converts local or web sessions into paginated, shareable HTML pages that show each prompt, tool call, and result.",
    license: "Apache-2.0",
    tier: "sessions",
    tags: ["transcripts", "publishing", "html", "sharing"],
  },
  {
    title: "Omnilogue",
    repo: "jhlee0409/omnilogue",
    url: "https://github.com/jhlee0409/omnilogue",
    description: "A desktop app and web server (formerly Claude Code History Viewer) to browse, search, and analyze AI coding-assistant history across Claude Code, Codex CLI, GitHub Copilot, Gemini CLI, Cursor, OpenCode and more, fully offline.",
    license: "MIT",
    tier: "sessions",
    tags: ["session-history", "search", "multi-agent", "offline"],
  },
  {
    title: "Agent Sessions",
    repo: "jazzyalex/agent-sessions",
    url: "https://github.com/jazzyalex/agent-sessions",
    description: "A local-first macOS app to browse, search, analyze, and resume coding-agent session history across Codex, Claude Code, OpenCode, Cursor Agent, Copilot CLI and other supported agents.",
    license: "MIT",
    tier: "sessions",
    tags: ["session-history", "macos", "resume", "multi-agent"],
  },
  {
    title: "opcode",
    repo: "winfunc/opcode",
    url: "https://github.com/winfunc/opcode",
    description: "A GUI app and toolkit for Claude Code (formerly Claudia) to manage interactive sessions, browse session history, create custom agents, run background agents, and track usage and cost in an analytics dashboard.",
    license: "AGPL-3.0",
    tier: "sessions",
    tags: ["gui", "session-management", "usage-analytics", "claude-code"],
  },
];

// Human-readable description of each tier for the stub body.
const TIER_BLURB = {
  usage: "a usage & cost tracker — it meters the tokens, spend, and plan rate-limit headroom a coding agent consumes, read from local session logs or provider usage endpoints",
  telemetry: "a telemetry / request-tracing layer — it captures a coding agent's OpenTelemetry metrics or raw API calls so cost, latency, and behaviour can be inspected and dashboarded",
  sessions: "a session-history / transcript viewer — it turns a coding agent's stored session logs into something you can browse, search, analyze, share, or resume",
};

// --- Adapter ------------------------------------------------------------------

function agentusageAdapter() {
  const seen = new Set();

  return {
    name: SOURCE_NAME,
    type: "observability",

    async fetch() {
      return records;
    },

    toComponent(item) {
      const base = slugify(item.title);
      const uname = uniqueName(base, seen);
      const desc = scrub(item.description).slice(0, 300);
      const tierBlurb = TIER_BLURB[item.tier] || "a coding-agent observability component";

      const ghMatch = (item.repo || "").match(/^([^/]+\/[^/]+)$/);
      const sourceRepo = ghMatch ? ghMatch[1] : "";
      const sourceUrl = item.url || (sourceRepo ? `https://github.com/${sourceRepo}` : "");

      return {
        frontmatter: {
          name: uname,
          type: "observability",
          description: desc,
          source_repo: sourceRepo,
          source_url: sourceUrl,
          license: item.license || "unknown",
          cli_compat: ["claude", "cursor", "codex", "opencode", "gemini"],
          maturity: "stable",
          stars: null,
          eval_score: null,
          verified_at: VERIFIED_AT,
          related: [],
          tags: ["agent-usage", "coding-agent", "observability", ...(item.tags || [])],
        },
        body:
          `## What it is\n${desc}\n\n` +
          `## When to use it\nReach for ${item.title} when you need to see what your coding agent harness actually did: it is ${tierBlurb}. It observes the HARNESS side (sessions, tokens, cost, rate limits, raw API calls) rather than an application's own LLM calls, which is what the LLM-tracing platforms already in observability (Langfuse, LangSmith, Helicone) cover; statuslines show a live number, this keeps the record.\n\n` +
          `## How to install / invoke\nSee the source repo or docs at ${sourceUrl}.\n\n` +
          `## Notes\nListed from Armory's agent-usage observability list — tools that meter, trace, and replay coding-agent sessions. Verified ${VERIFIED_AT}.`,
      };
    },
  };
}

// --- runCollection (mirrors crawl-mlmonitoring.mjs) --------------------------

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
  const args = argv.slice(2);
  const dryRun = !args.includes("--apply");
  try {
    const adapter = agentusageAdapter();
    const written = await runCollection(adapter, { dryRun });
    if (written.length === 0) {
      console.error("[agentusage] No stubs produced — check records array.");
      process.exit(1);
    }
    // Spot-check: print sample slugs from beginning, middle, end.
    const samples = [written[0], written[Math.floor(written.length / 2)], written[written.length - 1]];
    for (const s of samples) console.log(`[agentusage] sample: ${s.frontmatter.name}`);
  } catch (err) {
    console.error(`[agentusage] FATAL: ${err.message}`);
    process.exit(1);
  }
}

if (import.meta.url === `file://${process.argv[1]}`) main(process.argv);
