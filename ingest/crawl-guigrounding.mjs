#!/usr/bin/env node
// Component GUI-GROUNDING crawler. Curated list of the computer-use PERCEPTION /
// GROUNDING MODELS that let an agent SEE a screen and know WHERE to click — the
// vision-language(-action) models and screen parsers that turn a raw screenshot
// (+ an instruction) into structured interactive elements, target coordinates, or
// the next GUI action. This is the PERCEPTION layer of computer use, and it is
// cleanly DISTINCT from the computer-use AGENTS / drivers / platforms already in
// `infrastructure` (cua-computer-use-agent, surf-computer-use, open-operator,
// skyvern, bytebot, notte, multion, agent-e, steel-browser, browser-use): those
// DRIVE a browser/OS session, whereas these READ the pixels and ground an action
// into them. The call path: screen pixels -> GUI grounding/perception model (this)
// -> element coords / next action -> computer-use agent (the infra driver) -> OS /
// browser. It is also the READ-pixels mirror of the GENERATE-pixels media models in
// A28 (mediagen); adding model weights / inference libraries as components follows
// that same established precedent. Nothing across the 12 categories captured this
// layer: OmniParser and UI-TARS appear only as MCP server WRAPPERS (omniparser-mcp,
// ui-tars-desktop, omniparser-autogui-mcp) and the rest (OS-Atlas, ShowUI, UGround,
// Aguvis, CogAgent, SeeClick, GUI-Owl, Magma, OpenCUA, Aria-UI) have zero footprint —
// never the grounding model itself in `infrastructure`; identity is type-scoped so
// the MCP wrappers do not clash. Zero network calls — records are embedded for
// determinism.
//
// Run:
//   node ingest/crawl-guigrounding.mjs           # dry-run
//   node ingest/crawl-guigrounding.mjs --apply   # write to incoming/guigrounding/
import { mkdirSync, writeFileSync, existsSync, rmSync } from "node:fs";
import { join, dirname } from "node:path";
import { fileURLToPath } from "node:url";
import { toMarkdown, slugify } from "./crawl.mjs";
import { parseFrontmatter } from "./catalog.mjs";

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..");
const INCOMING = join(ROOT, "incoming");
const VERIFIED_AT = "2026-05-27";
const SOURCE_NAME = "guigrounding";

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
// tags }. All entries are real, broadly-known GUI-grounding / computer-use
// perception models with real GitHub repos. Titles slugify disjoint from the
// existing infrastructure list and from each other (verified). Licenses stated
// only where confidently verified; `unknown` where a project mixes code/weight
// licenses or its terms are not confidently known (honest provenance over a
// guess). The same names appear elsewhere only as unrelated `mcps` wrappers,
// which are type-scoped, so there is no clash in `infrastructure`.

const records = [
  // --- Tier 1: screen parser (screenshot -> structured interactive elements) ---
  {
    title: "OmniParser",
    repo: "microsoft/OmniParser",
    url: "https://github.com/microsoft/OmniParser",
    description: "A pure-vision screen-parsing tool that converts a UI screenshot into a structured, labeled set of interactive elements (detected icons/buttons plus functional captions), giving a separate planner LLM a reliable 'set of marks' to ground actions against without needing HTML or accessibility trees.",
    license: "MIT",
    tier: "parser",
    tags: ["screen-parsing", "icon-detection", "set-of-marks", "microsoft"],
  },

  // --- Tier 2: grounding models (instruction + screenshot -> element coords) ---
  {
    title: "UGround",
    repo: "OSU-NLP-Group/UGround",
    url: "https://github.com/OSU-NLP-Group/UGround",
    description: "A universal visual-grounding model for GUI agents that takes a screenshot and a natural-language referring expression and returns pixel coordinates of the target element, trained on large-scale web UI grounding data so a planner can click by description across web, desktop, and mobile.",
    license: "Apache-2.0",
    tier: "grounding",
    tags: ["visual-grounding", "coordinates", "referring-expression", "universal"],
  },
  {
    title: "Aria-UI",
    repo: "AriaUI/Aria-UI",
    url: "https://github.com/AriaUI/Aria-UI",
    description: "A vision-only grounding model for GUI instruction following that maps a natural-language instruction directly to the target element's coordinates on a screenshot, without relying on accessibility trees or DOM, so it generalizes across heterogeneous app and platform UIs.",
    license: "unknown",
    tier: "grounding",
    tags: ["visual-grounding", "instruction-following", "vision-only", "coordinates"],
  },
  {
    title: "SeeClick",
    repo: "njucckevin/SeeClick",
    url: "https://github.com/njucckevin/SeeClick",
    description: "A visual GUI-agent model that performs clicking from screenshots alone: given an instruction it predicts where to click on the interface, trained with GUI grounding pre-training so downstream automation does not depend on structured UI metadata.",
    license: "unknown",
    tier: "grounding",
    tags: ["gui-grounding", "click-prediction", "screenshot", "pretraining"],
  },

  // --- Tier 3: vision-language-action models (end-to-end GUI agent models) -----
  {
    title: "UI-TARS",
    repo: "bytedance/UI-TARS",
    url: "https://github.com/bytedance/UI-TARS",
    description: "A native GUI-agent model that takes a screenshot plus a task and directly outputs the next low-level action (click, type, scroll, drag) end-to-end, unifying perception, grounding, memory, and action in one vision-language-action model built to operate desktop and web interfaces autonomously.",
    license: "Apache-2.0",
    tier: "vla",
    tags: ["vision-language-action", "end-to-end", "native-agent", "bytedance"],
  },
  {
    title: "OS-Atlas",
    repo: "OS-Copilot/OS-Atlas",
    url: "https://github.com/OS-Copilot/OS-Atlas",
    description: "A foundation action model for generalist GUI agents trained on a large cross-platform corpus of grounding and action data, providing strong out-of-distribution GUI grounding and next-action prediction across Windows, macOS, Linux, web, and mobile from screenshots.",
    license: "Apache-2.0",
    tier: "vla",
    tags: ["foundation-action-model", "cross-platform", "grounding", "generalist"],
  },
  {
    title: "ShowUI",
    repo: "showlab/ShowUI",
    url: "https://github.com/showlab/ShowUI",
    description: "A lightweight vision-language-action model for GUI and web agents that uses UI-guided visual token selection to process screenshots efficiently and predict actions, enabling navigation and control of interfaces directly from pixels.",
    license: "Apache-2.0",
    tier: "vla",
    tags: ["vision-language-action", "lightweight", "token-selection", "navigation"],
  },
  {
    title: "Aguvis",
    repo: "xlang-ai/aguvis",
    url: "https://github.com/xlang-ai/aguvis",
    description: "A unified pure-vision framework and model family for autonomous GUI agents that grounds and acts from screenshots alone across platforms, decoupling planning from execution so a single visual policy can drive web, desktop, and mobile interfaces.",
    license: "unknown",
    tier: "vla",
    tags: ["pure-vision", "unified", "autonomous-agent", "cross-platform"],
  },
  {
    title: "CogAgent",
    repo: "THUDM/CogAgent",
    url: "https://github.com/THUDM/CogAgent",
    description: "A visual GUI-agent model built on a high-resolution vision-language backbone that takes a screenshot and goal and predicts the next GUI operation with its target location, specialized for understanding dense, high-resolution interface screenshots.",
    license: "Apache-2.0",
    tier: "vla",
    tags: ["visual-agent", "high-resolution", "operation-prediction", "vlm"],
  },
  {
    title: "GUI-Owl",
    repo: "X-PLUG/MobileAgent",
    url: "https://github.com/X-PLUG/MobileAgent",
    description: "A native end-to-end GUI-agent model (released within the Mobile-Agent line) that perceives a screenshot and performs grounded actions across mobile and desktop interfaces, serving as the foundation policy for a multi-agent computer-use framework.",
    license: "MIT",
    tier: "vla",
    tags: ["native-agent", "mobile", "grounded-actions", "end-to-end"],
  },
  {
    title: "Magma",
    repo: "microsoft/Magma",
    url: "https://github.com/microsoft/Magma",
    description: "A multimodal agentic foundation model that unifies UI navigation and physical-world (robotics) manipulation under one vision-language-action backbone, grounding instructions into actions on digital screens and real environments alike.",
    license: "MIT",
    tier: "vla",
    tags: ["agentic-foundation-model", "multimodal", "ui-and-robotics", "microsoft"],
  },
  {
    title: "OpenCUA",
    repo: "xlang-ai/OpenCUA",
    url: "https://github.com/xlang-ai/OpenCUA",
    description: "An open framework and model for computer-use agents that learns from large-scale screen-recording trajectories to produce a vision-language-action policy, giving a fully open, reproducible alternative to closed computer-use models for grounding and acting on a desktop.",
    license: "unknown",
    tier: "vla",
    tags: ["computer-use", "open", "trajectories", "vision-language-action"],
  },
];

// Human-readable description of each tier for the stub body.
const TIER_BLURB = {
  parser: "a screen parser — it converts a raw UI screenshot into a structured, labeled set of interactive elements for a separate planner LLM to reason over, without needing HTML or an accessibility tree",
  grounding: "a visual-grounding model — given a screenshot and a natural-language instruction it returns the target element's pixel coordinates, so a planner can click by description",
  vla: "a vision-language-action model — it takes a screenshot (and a task) and directly predicts the next low-level GUI action end-to-end, unifying perception, grounding, and action in one model",
};

// --- Adapter ------------------------------------------------------------------

function guigroundingAdapter() {
  const seen = new Set();

  return {
    name: SOURCE_NAME,
    type: "infrastructure",

    async fetch() {
      return records;
    },

    toComponent(item) {
      const base = slugify(item.title);
      const uname = uniqueName(base, seen);
      const desc = scrub(item.description).slice(0, 300);
      const tierBlurb = TIER_BLURB[item.tier] || "a GUI-grounding / computer-use perception component";

      const ghMatch = (item.repo || "").match(/^([^/]+\/[^/]+)$/);
      const sourceRepo = ghMatch ? ghMatch[1] : "";
      const sourceUrl = item.url || (sourceRepo ? `https://github.com/${sourceRepo}` : "");

      return {
        frontmatter: {
          name: uname,
          type: "infrastructure",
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
          tags: ["gui-grounding", "computer-use", "vision-language-action", "infrastructure", ...(item.tags || [])],
        },
        body:
          `## What it is\n${desc}\n\n` +
          `## When to use it\nReach for ${item.title} when your agent must SEE and act on a screen: it is ${tierBlurb}. It sits at the perception stage of computer use — screen pixels -> GUI grounding/perception model (this) -> element coords / next action -> computer-use agent (the infra driver, e.g. cua-computer-use-agent / surf-computer-use / open-operator / skyvern) -> OS or browser. Distinct from those driver/agent platforms (which run the browser/OS session) and the READ-pixels mirror of the GENERATE-pixels media models in Armory's mediagen list.\n\n` +
          `## How to install / invoke\nSee the source repo or docs at ${sourceUrl}.\n\n` +
          `## Notes\nListed from Armory's GUI-grounding / computer-use perception list — the vision models that turn a screenshot (plus an instruction) into clickable elements, coordinates, or the next GUI action. Appears elsewhere in the catalog only as MCP server wrappers (type-scoped), never as the grounding model itself in infrastructure. Verified ${VERIFIED_AT}.`,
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
    const adapter = guigroundingAdapter();
    const written = await runCollection(adapter, { dryRun });
    if (written.length === 0) {
      console.error("[guigrounding] No stubs produced — check records array.");
      process.exit(1);
    }
    // Spot-check: print sample slugs from beginning, middle, end.
    const samples = [written[0], written[Math.floor(written.length / 2)], written[written.length - 1]];
    for (const s of samples) console.log(`[guigrounding] sample: ${s.frontmatter.name}`);
  } catch (err) {
    console.error(`[guigrounding] FATAL: ${err.message}`);
    process.exit(1);
  }
}

if (import.meta.url === `file://${process.argv[1]}`) main(process.argv);
