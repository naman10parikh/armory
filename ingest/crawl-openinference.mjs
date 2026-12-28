#!/usr/bin/env node
// Component OPENINFERENCE crawler. Reads Arize-ai/openinference and emits one `observability` stub per
// published instrumentation package into incoming/openinference/: each one is installed on its own and
// traces one agent framework or model SDK (CrewAI, LangChain, Claude Agent SDK, ...) over OpenTelemetry.
// The repository itself is already a row (`openinference`); these point at the package folders inside it.
//
// Python: python/instrumentation/<pkg>/pyproject.toml. JavaScript: js/packages/<pkg>/package.json.
// Left out: packages their own manifest calls deprecated, folders with no manifest, and JS_SKIP below.
// `stars` stays null: the repository's count is not any single package's.
//
// Run:
//   node ingest/crawl-openinference.mjs           # dry-run
//   node ingest/crawl-openinference.mjs --apply   # write to incoming/openinference/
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
const SOURCE_NAME = "openinference";
const REPO = "Arize-ai/openinference";
const REPO_URL = `https://github.com/${REPO}`;
const DESC_MAX = 300;
// Shared utilities that instrument nothing themselves, and the LangChain v0 build (the main one covers 0.2 to 1.x).
const JS_SKIP = new Set([
  "openinference-core", "openinference-genai", "openinference-semantic-conventions",
  "openinference-instrumentation-langchain-v0",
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

// --- Readers -----------------------------------------------------------------

// Markdown links, bold and code marks become plain text.
function plain(s) {
  return scrub(s.replace(/\[([^\]]+)\]\([^)]*\)/g, "$1").replace(/\*\*|`/g, ""));
}

// The sentences of the README's opening prose: what stands before the first `## ` or the first list, without
// headings, badges and quotes. Three upstream slips are put right: a stray full stop before "which", CrewAI's
// "Crews are" pasted into other packages, and the Node SDK named in a Python package.
function readIntro(readme, language) {
  return readme.split(/^(?:## |\s*[-*] )/m)[0].split(/\r?\n\s*\r?\n/)
    .map((p) => p.trim().replace(/^# .*\r?\n/, ""))
    .filter((p) => p && !/^([#>|<]|!\[|\[!\[|```)/.test(p) && !p.endsWith(":"))
    .map((p) => plain(p).replace(/\. which /g, ", which ").replace(/^(Crews|Guards) are /, "Traces are "))
    .flatMap((p) => (/[.!?]$/.test(p) ? p : `${p}.`).split(/(?<=[.!?])(?<!\bex\.)\s+(?=[A-Z])/))
    .filter((s) => language !== "Python" || !s.includes("sdk-trace-node"));
}

// Whole sentences while they fit; the first is cut only when it is too long by itself.
function fit(sentences, max) {
  let out = clip(sentences[0], max);
  for (const s of sentences.slice(1)) {
    if (out.length + 1 + s.length > max) break;
    out += ` ${s}`;
  }
  return out;
}

const read = (path) => (existsSync(path) ? readFileSync(path, "utf8") : "");

function readPython(root) {
  const base = "python/instrumentation";
  return readdirSync(join(root, base)).sort().flatMap((folder) => {
    const toml = read(join(root, base, folder, "pyproject.toml"));
    if (!toml) return [];
    const field = (key) => new RegExp(`^${key} = "([^"]*)"`, "m").exec(toml)?.[1] || "";
    const targets = /^instruments = \[([\s\S]*?)^\]/m.exec(toml)?.[1] || "";
    // `[project.entry-points.openinference_instrumentor]` names the class; a span processor is not one to call.
    const entry = /^\[project\.entry-points\.openinference_instrumentor\]\s+\S+ = "([\w.]+):(\w+Instrumentor)"/m.exec(toml);
    return [{
      language: "Python",
      pkg: field("name"),
      summary: field("description"),
      license: field("license"),
      stable: /Development Status :: 5/.test(toml),
      targets: [...targets.matchAll(/"([^"]+)"/g)].map((m) => m[1]),
      usage: entry ? `from ${entry[1]} import ${entry[2]}\n\n${entry[2]}().instrument()` : "",
      path: `${base}/${folder}`,
    }];
  });
}

function readJs(root) {
  const base = "js/packages";
  return readdirSync(join(root, base)).sort().filter((f) => !JS_SKIP.has(f)).flatMap((folder) => {
    const json = read(join(root, base, folder, "package.json"));
    if (!json) return [];
    const p = JSON.parse(json);
    if (p.private) return [];
    return [{
      language: "JavaScript",
      pkg: p.name,
      summary: p.description,
      license: p.license,
      stable: !/^0\./.test(p.version),
      targets: Object.entries(p.peerDependencies || {})
        .filter(([dep]) => !dep.startsWith("@opentelemetry/")).map(([dep, range]) => `${dep} ${range}`),
      usage: "",
      path: `${base}/${folder}`,
    }];
  });
}

// --- Adapter -----------------------------------------------------------------

function openinferenceAdapter() {
  return {
    name: SOURCE_NAME,

    async fetch() {
      const tmp = mkdtempSync(join(tmpdir(), "openinference-"));
      try {
        execFileSync("git", ["clone", "--quiet", "--depth", "1", REPO_URL, tmp], { stdio: "pipe" });
        const all = [...readPython(tmp), ...readJs(tmp)];
        const kept = all.filter((r) => !/deprecated/i.test(r.summary || ""));
        for (const rec of kept) {
          rec.intro = readIntro(read(join(tmp, rec.path, "README.md")), rec.language);
          if (!rec.pkg || !rec.summary || !rec.license || !rec.intro.length) {
            throw new Error(`unreadable package: ${rec.path} (name, description, licence or README missing)`);
          }
        }
        console.log(`[${SOURCE_NAME}] ${all.length} packages, ${kept.length} kept (${all.length - kept.length} deprecated)`);
        return kept;
      } finally {
        rmSync(tmp, { recursive: true, force: true });
      }
    },

    toComponent(rec) {
      const url = `${REPO_URL}/tree/main/${rec.path}`;
      const summary = plain(rec.summary).replace(/\.?$/, ".");
      const python = rec.language === "Python";
      const install = python ? `pip install ${rec.pkg}` : `npm install ${rec.pkg}`;
      return {
        frontmatter: {
          name: slugify(rec.pkg),
          type: "observability",
          description: fit([summary, ...rec.intro], DESC_MAX),
          source_repo: REPO,
          source_url: url,
          license: rec.license,
          cli_compat: ["claude", "cursor", "codex", "opencode", "gemini"],
          maturity: rec.stable ? "stable" : "beta",
          stars: null,
          eval_score: null,
          verified_at: VERIFIED_AT,
          related: ["openinference"],
          tags: ["observability", "opentelemetry", "tracing", "openinference", python ? "python" : "javascript"],
        },
        body:
          `## What it is\n${summary} ${rec.intro.join(" ")}\n\n` +
          `## When to use it\nWhen a ${rec.language} agent or app runs on this SDK or framework and its runs should ` +
          `show up in an OpenTelemetry backend that reads OpenInference spans, such as Arize Phoenix.` +
          `${rec.targets.length ? ` Works with ${rec.targets.map((t) => `\`${t}\``).join(", ")}.` : ""}\n\n` +
          `## How to install / invoke\n\`\`\`bash\n${install}\n\`\`\`\n\n` +
          `${rec.usage ? `Set up an OpenTelemetry tracer provider and exporter, then:\n\n\`\`\`python\n${rec.usage}\n\`\`\`\n\n` : ""}` +
          `The full setup is in the [package README](${url}).\n\n` +
          `## Notes\nOne package of ${REPO}. Spans can carry prompts and outputs, so check what the exporter ` +
          `sends before pointing it at a hosted backend.`,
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
    const written = await runCollection(openinferenceAdapter(), { dryRun });
    if (written.length === 0) throw new Error("no stubs produced; check the source layout");
    console.log(`[${SOURCE_NAME}] sample: ${written[0].frontmatter.name}`);
  } catch (err) {
    console.error(`[${SOURCE_NAME}] FATAL: ${err.message}`);
    process.exit(1);
  }
}

if (import.meta.url === `file://${process.argv[1]}`) main(process.argv);
