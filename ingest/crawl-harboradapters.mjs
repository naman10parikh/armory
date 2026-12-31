#!/usr/bin/env node
// Component HARBOR-ADAPTERS crawler. Reads adapters/ in harbor-framework/harbor (harborframework.com) and emits one
// `evals` stub per agent benchmark into incoming/harboradapters/. An adapter turns a published benchmark into Harbor
// tasks, so a real agent CLI (Claude Code, Codex, OpenHands, ...) can be scored on it in a container.
// Harbor itself is already a row (`harbor-framework-harbor`); these point at the adapter folders inside its repository.
//
// Kept: an adapter whose adapter_metadata.json says the original benchmark runs an agent ("harness": "agent" on every
// split). Left out: the rest (mostly question sets), a README with no sentence that
// says what the benchmark is, and EXCLUDED and COVERED below.
// `stars` stays null: the repository's count is not any single adapter's.
//
// Run:
//   node ingest/crawl-harboradapters.mjs           # dry-run
//   node ingest/crawl-harboradapters.mjs --apply   # write to incoming/harboradapters/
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
const VERIFIED_AT = new Date().toISOString().slice(0, 10); // the UTC day of this crawl
const SOURCE_NAME = "harboradapters";
const REPO = "harbor-framework/harbor";
const REPO_URL = `https://github.com/${REPO}`;
const LICENSE = "Apache-2.0"; // Harbor's own; each benchmark keeps its own licence, and the notes say so
const DESC_MIN = 40;
const DESC_MAX = 300;
const EXCLUDED = new Set([
  "mmmlu", "pixiu", // marked "agent" upstream, but they are question sets
  "rexbench", // only 2 of its 12 tasks are public
]);
// crawl-inspectevals.mjs already lists these benchmarks.
const COVERED = new Set(["cybergym", "frontier-cs-algorithm", "gaia", "osworld", "swelancer", "theagentcompany"]);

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

// --- Reader ------------------------------------------------------------------

const bare = (s) => s.toLowerCase().replace(/[^a-z0-9]/g, "");

function plain(md) {
  return scrub(md
    .replace(/!\[[^\]]*\]\([^)]*\)/g, "")
    .replace(/\s*\(\[[^\]]*\]\([^)]*\)(?:,\s*\[[^\]]*\]\([^)]*\))*\)/g, "") // "([paper](...), [GitHub](...))"
    .replace(/\[([^\]]*)\]\([^)]*\)/g, "$1")
    .replace(/\*\*|__|`/g, "")
    .replace(/(^|\s)\*(\S[^*]*)\*/g, "$1$2"));
}

// The README's prose paragraphs: no code, headings, tables, quotes or lists.
function paragraphs(md) {
  const out = [];
  let cur = [];
  const flush = () => { if (cur.length) out.push(plain(cur.join(" "))); cur = []; };
  for (const line of md.replace(/```[\s\S]*?```/g, "\n").replace(/<!--[\s\S]*?-->/g, "").split(/\r?\n/)) {
    if (/^\s*$|^\s*(#|\||>|<|[-*+]\s|\d+\.\s|---)/.test(line)) flush();
    else cur.push(line.trim());
  }
  flush();
  return out;
}

const sentences = (p) => p.split(/(?<=[.!?])\s+(?=[A-Z0-9])/);

// What the benchmark is, in upstream's words: the first sentence that opens with its name ("The" allowed) and, when
// short, the next one. Sentences about the adapter are skipped. "" when the README has none.
function describe(md, title) {
  for (const p of paragraphs(md)) {
    const all = sentences(p);
    const i = all.findIndex((s) => s.length >= DESC_MIN && !/\badapter\b/i.test(s) &&
      bare(s.replace(/^The /, "")).startsWith(bare(title)));
    if (i === -1) continue;
    const next = all[i + 1];
    const more = next && /[.!?]$/.test(next) && !/\b(adapter|this branch)\b/i.test(next) && all[i].length + next.length < 230;
    return `${all[i].replace(/:$/, ".")}${more ? ` ${next}` : ""}`;
  }
  return "";
}

function readAdapter(dir, id, registry) {
  const meta = [JSON.parse(readFileSync(join(dir, id, "adapter_metadata.json"), "utf8"))].flat()[0];
  const md = readFileSync(join(dir, id, "README.md"), "utf8");
  const heading = plain(/^#{1,2} (.+)$/m.exec(md.replace(/```[\s\S]*?```/g, ""))?.[1] || id);
  const title = heading.replace(/\s*(→|->|\bto\b)\s*Harbor.*$/i, "").replace(/\s+(Harbor )?Adapter.*$/i, "").split("/")[0].trim() || id;
  // A dataset in registry.json runs by name; the others are built from the adapter first.
  const dataset = registry.find((d) => bare(d.name) === bare(id));
  return {
    id,
    title,
    description: describe(md, title),
    isAgent: (meta.original_benchmark || []).length > 0 && meta.original_benchmark.every((b) => b.harness === "agent"),
    // Count what the command below runs: a registered dataset can hold fewer tasks than the adapter makes.
    splits: dataset ? [{ name: `${dataset.name}@${dataset.version}`, size: dataset.tasks.length }]
      : (meta.harbor_adapter || []).filter((s) => s.adapted_benchmark_size)
        .map((s) => ({ name: scrub(s.split), size: s.adapted_benchmark_size })),
    dataset,
  };
}

// --- Adapter -----------------------------------------------------------------

function harborAdaptersAdapter() {
  return {
    name: SOURCE_NAME,

    async fetch() {
      const tmp = mkdtempSync(join(tmpdir(), "harboradapters-"));
      try {
        // A sparse clone: the root files (registry.json) and adapters/.
        execFileSync("git", ["clone", "--quiet", "--depth", "1", "--filter=blob:none", "--sparse", REPO_URL, tmp], { stdio: "pipe" });
        execFileSync("git", ["-C", tmp, "sparse-checkout", "set", "adapters"], { stdio: "pipe" });
        const registry = JSON.parse(readFileSync(join(tmp, "registry.json"), "utf8"));
        const dir = join(tmp, "adapters");
        const all = readdirSync(dir).sort()
          .filter((id) => existsSync(join(dir, id, "adapter_metadata.json")) && existsSync(join(dir, id, "README.md")))
          .map((id) => readAdapter(dir, id, registry));
        const kept = all.filter((r) => r.isAgent && !EXCLUDED.has(r.id) && !COVERED.has(r.id) && r.description);
        console.log(`[${SOURCE_NAME}] ${all.length} adapters, ${kept.length} kept`);
        console.log(`[${SOURCE_NAME}] left out: ${all.filter((r) => !kept.includes(r)).map((r) => r.id).join(", ")}`);
        return kept;
      } finally {
        rmSync(tmp, { recursive: true, force: true });
      }
    },

    toComponent(rec) {
      const url = `${REPO_URL}/tree/main/adapters/${rec.id}`;
      const what = `${rec.title} as Harbor tasks. ${rec.description}`;
      const sizes = rec.splits.map((s) => `${s.size.toLocaleString("en-US")} (${s.name})`).join(", ");
      const run = (target) => `harbor run ${target} -a <agent> -m "<provider/model>"`;
      const install = rec.dataset
        ? `\`\`\`bash\nuv tool install harbor\n${run(`-d "${rec.dataset.name}@${rec.dataset.version}"`)}\n\`\`\``
        : `This one is not in Harbor's \`registry.json\`, so build the tasks from the adapter: follow [its README](${url}), then run the folder it wrote.\n\n` +
          `\`\`\`bash\nuv tool install harbor\ngit clone ${REPO_URL}\ncd harbor/adapters/${rec.id}   # generate the tasks as the README says\n${run("-p <generated tasks folder>")}\n\`\`\``;
      return {
        frontmatter: {
          name: slugify(`harbor-${rec.id}`),
          type: "evals",
          description: clip(what, DESC_MAX),
          source_repo: REPO,
          source_url: url,
          license: LICENSE,
          cli_compat: ["claude", "codex", "cursor", "gemini", "opencode"], // agents Harbor can run
          maturity: "beta",
          stars: null,
          eval_score: null,
          verified_at: VERIFIED_AT,
          related: ["harbor-framework-harbor"],
          tags: ["evals", "harbor", "benchmark", "agent-eval"],
        },
        body:
          `## What it is\n${what}${sizes ? `\n\nTasks: ${sizes}.` : ""}\n\n` +
          `## When to use it\nWhen you want to score a coding agent or a model on ${rec.title} in containers, with the same command as your other Harbor benchmarks.\n\n` +
          `## How to install / invoke\n${install}\n\n` +
          `## Notes\nNeeds Docker or one of Harbor's cloud sandboxes, and a key for the model. ` +
          `${LICENSE} covers Harbor's repository; the benchmark's own data and code keep their own licence, so check it first. ` +
          `The adapter's README records how its scores compare with the original benchmark's.`,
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
    const written = await runCollection(harborAdaptersAdapter(), { dryRun });
    if (written.length === 0) throw new Error("no stubs produced; check the source layout");
    console.log(`[${SOURCE_NAME}] sample: ${written[0].frontmatter.name}`);
  } catch (err) {
    console.error(`[${SOURCE_NAME}] FATAL: ${err.message}`);
    process.exit(1);
  }
}

if (import.meta.url === `file://${process.argv[1]}`) main(process.argv);
