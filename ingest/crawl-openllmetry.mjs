#!/usr/bin/env node
// Component OPENLLMETRY crawler. Reads traceloop/openllmetry and emits one `observability` stub per
// published Python instrumentation package into incoming/openllmetry/: each one is installed on its own and
// traces one vector database or model SDK (Qdrant, Pinecone, SageMaker, ...) over OpenTelemetry.
// The repository itself is already a row (`openllmetry`); these point at the package folders inside it.
//
// Left out: COVERED below, the SDKs and frameworks crawl-openinference.mjs already lists a tracing package
// for. A package upstream adds later comes in by itself unless it is named there.
// `stars` stays null: the repository's count is not any single package's.
//
// Run:
//   node ingest/crawl-openllmetry.mjs           # dry-run
//   node ingest/crawl-openllmetry.mjs --apply   # write to incoming/openllmetry/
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
const SOURCE_NAME = "openllmetry";
const REPO = "traceloop/openllmetry";
const REPO_URL = `https://github.com/${REPO}`;
const PREFIX = "opentelemetry-instrumentation-";
const DESC_MAX = 300;
const COVERED = new Set([
  "agno", "anthropic", "bedrock", "cohere", "crewai", "google-generativeai", "groq", "haystack", "langchain",
  "litellm", "llamaindex", "mcp", "mistralai", "ollama", "openai", "openai-agents", "together", "vertexai",
]);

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

// The README's first prose paragraph as plain text, with one upstream typo put right.
function readIntro(readme) {
  const para = readme.split(/^## /m)[0].split(/\r?\n\s*\r?\n/).map((p) => p.trim())
    .find((p) => p && !/^[#<>|[!]/.test(p)) || "";
  return scrub(para.replace(/\[([^\]]+)\]\([^)]*\)/g, "$1").replace(/\*\*|`/g, "")).replace("texte ", "text ");
}

function readPackage(root, folder) {
  const dir = join(root, "packages", folder);
  const toml = readFileSync(join(dir, "pyproject.toml"), "utf8");
  const readme = readFileSync(join(dir, "README.md"), "utf8");
  const field = (key) => new RegExp(`^${key} = "([^"]*)"`, "m").exec(toml)?.[1] || "";
  const entry = /^\[project\.entry-points\."opentelemetry_instrumentor"\]\s+\S+ = "([\w.]+):(\w+)"/m.exec(toml);
  const targets = /^instruments = \[([^\]]*)\]/m.exec(toml)?.[1] || "";
  const rec = {
    path: `packages/${folder}`,
    pkg: field("name"),
    summary: scrub(field("description")),
    license: field("license"),
    intro: readIntro(readme),
    module: entry?.[1],
    cls: entry?.[2],
    targets: [...targets.matchAll(/"([^"]+)"/g)].map((m) => m[1]),
    logsContent: readme.includes("TRACELOOP_TRACE_CONTENT"),
  };
  for (const k of ["pkg", "summary", "license", "intro", "module", "cls"]) {
    if (!rec[k]) throw new Error(`unreadable package: ${rec.path} (no ${k})`);
  }
  return rec;
}

// --- Adapter -----------------------------------------------------------------

function openllmetryAdapter() {
  return {
    name: SOURCE_NAME,

    async fetch() {
      const tmp = mkdtempSync(join(tmpdir(), "openllmetry-"));
      try {
        execFileSync("git", ["clone", "--quiet", "--depth", "1", REPO_URL, tmp], { stdio: "pipe" });
        const all = readdirSync(join(tmp, "packages")).sort().filter((f) => f.startsWith(PREFIX));
        const kept = all.filter((f) => !COVERED.has(f.slice(PREFIX.length)));
        console.log(`[${SOURCE_NAME}] ${all.length} packages, ${kept.length} kept (the rest have an OpenInference row)`);
        return kept.map((f) => readPackage(tmp, f));
      } finally {
        rmSync(tmp, { recursive: true, force: true });
      }
    },

    toComponent(rec) {
      const url = `${REPO_URL}/tree/main/${rec.path}`;
      const what = `${rec.summary.replace(/\.?$/, ".")} ${rec.intro}`;
      return {
        frontmatter: {
          name: slugify(rec.pkg),
          type: "observability",
          description: clip(what, DESC_MAX),
          source_repo: REPO,
          source_url: url,
          license: rec.license,
          cli_compat: ["claude", "cursor", "codex", "opencode", "gemini"],
          maturity: "beta",
          stars: null,
          eval_score: null,
          verified_at: VERIFIED_AT,
          related: ["openllmetry"],
          tags: ["observability", "opentelemetry", "tracing", "openllmetry", "python"],
        },
        body:
          `## What it is\n${what}\n\n` +
          `## When to use it\nWhen a Python agent or app makes these calls and they should show up as spans in an ` +
          `OpenTelemetry backend.${rec.targets.length ? ` Instruments ${rec.targets.map((t) => `\`${t}\``).join(", ")}.` : ""}\n\n` +
          `## How to install / invoke\n\`\`\`bash\npip install ${rec.pkg}\n\`\`\`\n\n` +
          `Set up an OpenTelemetry tracer provider and exporter, then:\n\n` +
          `\`\`\`python\nfrom ${rec.module} import ${rec.cls}\n\n${rec.cls}().instrument()\n\`\`\`\n\n` +
          `The full setup is in the [package README](${url}).\n\n` +
          `## Notes\nOne package of ${REPO}.` +
          `${rec.logsContent ? " It writes request and response content to spans by default; set `TRACELOOP_TRACE_CONTENT=false` to stop that." : ""}`,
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
    const written = await runCollection(openllmetryAdapter(), { dryRun });
    if (written.length === 0) throw new Error("no stubs produced; check the source layout");
    console.log(`[${SOURCE_NAME}] sample: ${written[0].frontmatter.name}`);
  } catch (err) {
    console.error(`[${SOURCE_NAME}] FATAL: ${err.message}`);
    process.exit(1);
  }
}

if (import.meta.url === `file://${process.argv[1]}`) main(process.argv);
