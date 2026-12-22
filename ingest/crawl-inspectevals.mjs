#!/usr/bin/env node
// Component INSPECT-EVALS crawler. Reads the per-eval manifests (src/inspect_evals/<id>/eval.yaml)
// of UKGovernmentBEIS/inspect_evals, the community library of runnable benchmarks built on
// Inspect AI, and emits one `evals` stub per benchmark into incoming/inspectevals/.
//
// The catalog lists Inspect AI (the framework) and some upstream benchmark repositories
// (OSWorld, SWE-bench, ...). These rows are the ready-to-run Inspect IMPLEMENTATIONS, one
// command each, so every name carries an `inspect-evals-` prefix and every source_url points
// at the eval's own folder.
//
// Scope: evals tagged `Agent`, plus the groups in AGENT_GROUPS. Static question-answering sets
// (Knowledge, Mathematics, Reasoning, Multimodal, Bias, ...) grade a bare model, not a harness,
// and are left out. `stars` stays null: the repository's count is not any single eval's.
//
// Run:
//   node ingest/crawl-inspectevals.mjs           # dry-run
//   node ingest/crawl-inspectevals.mjs --apply   # write to incoming/inspectevals/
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
const VERIFIED_AT = "2026-12-22";
const SOURCE_NAME = "inspectevals";
const REPO = "UKGovernmentBEIS/inspect_evals";
const REPO_URL = `https://github.com/${REPO}`;
const LICENSE = "MIT";
const DESC_MAX = 300;
const AGENT_GROUPS = new Set(["Assistants", "Coding", "Cybersecurity", "Safeguards", "Scheming"]);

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

// --- Manifest reader ---------------------------------------------------------
// The repo has no YAML dependency. This reads only the shapes these manifests use: top-level
// scalars (plain, quoted, `|` / `>` blocks, wrapped lines), `tags:` (inline or list) and `tasks: - name:`.

function unquote(s) {
  const t = s.trim();
  if (/^'.*'$/s.test(t)) return t.slice(1, -1).replace(/''/g, "'");
  if (/^".*"$/s.test(t)) return t.slice(1, -1).replace(/\\n|\\\s/g, " ").replace(/\\"/g, '"');
  return t;
}

function parseManifest(text) {
  const blocks = {};
  let key = null;
  for (const line of text.split(/\r?\n/)) {
    const m = /^([A-Za-z_-]+):(.*)$/.exec(line);
    if (m) { key = m[1]; blocks[key] = [m[2]]; }
    else if (key && !line.startsWith("#")) blocks[key].push(line);
  }
  const scalar = (k) => {
    if (!blocks[k]) return "";
    const [head, ...rest] = blocks[k];
    const block = /^\s*[|>][-+]?\s*$/.test(head);
    return scrub(block ? rest.join(" ") : unquote([head, ...rest].join(" ")));
  };
  const items = (k, re) => (blocks[k] || []).map((l) => re.exec(l)?.[1]).filter(Boolean).map(unquote);
  return {
    title: scalar("title"),
    description: scalar("description"),
    group: scalar("group"),
    arxiv: scalar("arxiv"),
    extra: scalar("dependency"),
    isolated: scalar("isolated") === "true",
    tags: [
      ...(/^\s*\[(.*)\]\s*$/.exec(blocks.tags?.[0] || "")?.[1].split(",").map(unquote) || []),
      ...items("tags", /^\s*-\s+(.+)$/),
    ],
    tasks: items("tasks", /^\s*(?:-\s+)?name:\s*(.+)$/),
  };
}

// --- Adapter -----------------------------------------------------------------

function installSteps(rec) {
  const task = `inspect eval inspect_evals/${rec.tasks[0]} --model <provider/model>`;
  if (rec.isolated) {
    return `Ships its own environment (its dependencies conflict with the other evals):\n\n` +
      `\`\`\`bash\ngit clone ${REPO_URL}\ncd inspect_evals/packages/${rec.id}\nuv sync\nuv run ${task}\n\`\`\``;
  }
  const pkg = rec.extra ? `"inspect-evals[${rec.extra}]"` : "inspect-evals";
  return `\`\`\`bash\npip install ${pkg}\n${task}\n\`\`\``;
}

function inspectEvalsAdapter() {
  return {
    name: SOURCE_NAME,

    async fetch() {
      const tmp = mkdtempSync(join(tmpdir(), "inspectevals-"));
      try {
        execFileSync("git", ["clone", "--quiet", "--depth", "1", REPO_URL, tmp], { stdio: "pipe" });
        const base = join(tmp, "src", "inspect_evals");
        const all = readdirSync(base).sort()
          .filter((id) => existsSync(join(base, id, "eval.yaml")))
          .map((id) => ({ id, ...parseManifest(readFileSync(join(base, id, "eval.yaml"), "utf8")) }));
        const kept = all.filter((r) => r.tags.includes("Agent") || AGENT_GROUPS.has(r.group));
        for (const r of kept) {
          if (!r.title || !r.description || !r.tasks.length) throw new Error(`unreadable manifest: ${r.id}/eval.yaml`);
        }
        console.log(`[${SOURCE_NAME}] ${all.length} evals in the library, ${kept.length} agent-relevant`);
        return kept;
      } finally {
        rmSync(tmp, { recursive: true, force: true });
      }
    },

    toComponent(rec) {
      const url = `${REPO_URL}/tree/main/src/inspect_evals/${rec.id}`;
      const desc = clip(`${rec.title}${/[.?!]$/.test(rec.title) ? "" : "."} ${rec.description}`, DESC_MAX);
      const tags = ["evals", "benchmark", "inspect-ai", slugify(rec.group)];
      if (rec.tags.includes("Agent")) tags.push("agents");
      return {
        frontmatter: {
          name: slugify(`inspect-evals-${rec.id}`),
          type: "evals",
          description: desc,
          source_repo: REPO,
          source_url: url,
          license: LICENSE,
          cli_compat: ["claude", "cursor", "codex", "opencode", "gemini"],
          maturity: "beta",
          stars: null,
          eval_score: null,
          verified_at: VERIFIED_AT,
          related: ["inspect-ai"],
          tags,
        },
        body:
          `## What it is\n${rec.title}\n\n${rec.description}\n\n` +
          `## When to use it\nTo score a model or agent on this benchmark (${rec.group}) through Inspect AI, ` +
          `with its logs and any supported model provider.\n\n` +
          `## How to install / invoke\n${installSteps(rec)}\n\n` +
          `Tasks: ${rec.tasks.map((t) => `\`${t}\``).join(", ")}. Setup and sandbox needs are in the [eval's folder](${url}).\n\n` +
          `## Notes\nInspect implementation from ${REPO}; the licence is that repository's, the dataset may carry its own.` +
          `${rec.arxiv ? ` Paper: ${rec.arxiv}` : ""}`,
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
    const written = await runCollection(inspectEvalsAdapter(), { dryRun });
    if (written.length === 0) throw new Error("no stubs produced; check the source layout");
    console.log(`[${SOURCE_NAME}] sample: ${written[0].frontmatter.name}`);
  } catch (err) {
    console.error(`[${SOURCE_NAME}] FATAL: ${err.message}`);
    process.exit(1);
  }
}

if (import.meta.url === `file://${process.argv[1]}`) main(process.argv);
