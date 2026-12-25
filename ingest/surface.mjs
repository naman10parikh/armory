#!/usr/bin/env node
// surface.mjs — Surfaces catalog-only types as browsable root folders.
//
// For MCP components → generates root mcp/<slug>.json (install configs).
// For non-real-file types → generates slim card .md files at the type root.
//
// Idempotent (--apply): resets each generated type's root dir, then re-emits.
// NEVER touches: skills/ agents/ commands/ hooks/ rules/ (real vendored files from TASK 1)
// NEVER touches: brain/, catalog.json, armory-mcp/, cli/, armory-skill/, .github/, skills/, subagents/, workflows/, hooks/, claudemd-rules/
//
// Every README it writes, and the top README, states when catalog.json was last generated: its generated_at,
// verbatim, the one timestamp (CP147 T12). scripts/lint-catalog.mjs fails while any of them states another.
// The nightly refresh runs it after its last catalog rebuild; run it after `node ingest/catalog.mjs` too.
//
// Usage:
//   node ingest/surface.mjs           # dry-run: prints counts
//   node ingest/surface.mjs --apply   # reset + generate

import {
  existsSync, mkdirSync, rmSync, readdirSync,
  readFileSync, writeFileSync, openSync, readSync, closeSync,
} from "node:fs";
import { join, dirname, basename } from "node:path";
import { fileURLToPath } from "node:url";

const DRY_RUN = !process.argv.includes("--apply");
const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..");
const BRAIN = join(ROOT, "brain", "components");

// Real-file types already vendored at root — DO NOT generate/reset these
const REAL_FILE_TYPES = new Set(["skills", "subagents", "workflows", "hooks", "claudemd-rules"]);

// Catalog-only types that get generated root folders
const CATALOG_TYPES = [
  "subagents",
  "clis-tools",
  "evals",
  "observability",
  "infrastructure",
  "memory",
  "identity",
  "workflows",
  // claudemd-rules already has real counterpart in .claude/rules — expose as catalog view
  "claudemd-rules",
];

// ── the one timestamp ────────────────────────────────────────────────────────

// The READMEs that state when the catalog was last generated: the top one and each one this script writes.
export const STAMPED = ["README.md", "mcps/README.md",
  ...CATALOG_TYPES.filter((t) => !REAL_FILE_TYPES.has(t)).map((t) => `${t}/README.md`)];
export const stampLine = (when) => `**Last updated:** ${when} (UTC), when \`catalog.json\` was last generated.`;
const STAMP_LINE = /^\*\*Last updated:\*\* .*$/m;

// catalog.json's generated_at, read from the head of the file (ingest/catalog.mjs writes it first).
function generatedAt() {
  const fd = openSync(join(ROOT, "catalog.json"), "r");
  const head = Buffer.alloc(4096);
  const n = readSync(fd, head, 0, head.length, 0);
  closeSync(fd);
  const m = /"generated_at":\s*"([^"]+)"/.exec(head.toString("utf8", 0, n));
  if (!m) throw new Error("catalog.json has no generated_at at its head; run node ingest/catalog.mjs");
  return m[1];
}

// The top README keeps its own text; only its stamp line is set, under the badges the first time.
function stampTopReadme(when) {
  const path = join(ROOT, "README.md");
  const text = readFileSync(path, "utf8");
  if (STAMP_LINE.test(text)) return text.replace(STAMP_LINE, stampLine(when));
  const badges = /^!\[components\].*$/m.exec(text);
  if (!badges) throw new Error("README.md: no stamp line and no badge line to put one under");
  const at = badges.index + badges[0].length;
  return `${text.slice(0, at)}\n\n${stampLine(when)}${text.slice(at)}`;
}

// ── helpers ──────────────────────────────────────────────────────────────────

function ensureDir(p) {
  if (!existsSync(p)) mkdirSync(p, { recursive: true });
}

function resetDir(p) {
  if (existsSync(p)) rmSync(p, { recursive: true, force: true });
  mkdirSync(p, { recursive: true });
}

/** Parse YAML frontmatter from a markdown file. Returns an object. */
function parseFrontmatter(content) {
  const m = content.match(/^---\n([\s\S]*?)\n---/);
  if (!m) return {};
  const fm = {};
  for (const line of m[1].split("\n")) {
    const colon = line.indexOf(":");
    if (colon < 0) continue;
    const key = line.slice(0, colon).trim();
    let val = line.slice(colon + 1).trim();
    // strip inline YAML string quotes
    if ((val.startsWith("'") && val.endsWith("'")) ||
        (val.startsWith('"') && val.endsWith('"'))) {
      val = val.slice(1, -1);
    }
    if (val) fm[key] = val;
  }
  return fm;
}

/** Read a brain component directory and return array of parsed entries. */
function loadBrainType(type) {
  const dir = join(BRAIN, type);
  if (!existsSync(dir)) return [];
  const entries = [];
  for (const name of readdirSync(dir)) {
    if (!name.endsWith(".md")) continue;
    if (basename(name, ".md") === type) continue; // the shelf's hub note, not a component (catalog.mjs skips it too)
    const content = readFileSync(join(dir, name), "utf8");
    const fm = parseFrontmatter(content);
    // Pull description from multiline block if value is just ">"
    let desc = fm.description || "";
    if (desc === ">") {
      const m = content.match(/^description:\s*>\n\s+([\s\S]+?)(?=\n\S|\n---)/m);
      if (m) desc = m[1].replace(/\n\s+/g, " ").trim();
    }
    entries.push({
      slug: basename(name, ".md"),
      name: fm.name || basename(name, ".md"),
      type: fm.type || type,
      description: desc,
      source_repo: fm.source_repo || "",
      source_url: fm.source_url || "",
      license: fm.license || "unknown",
    });
  }
  return entries;
}

// ── MCP generation ────────────────────────────────────────────────────────────

// Which packages the registry says come from the row's own repository (scripts/check-installs.mjs --write).
const CHECKED = JSON.parse(readFileSync(join(ROOT, "web", "src", "data", "install-check.json"), "utf8")).rows;

// "owner/repo" from a GitHub link (folder and file links included) or from a plain "owner/repo", else "".
function githubRepo(value) {
  const m = /^https?:\/\/(?:www\.)?github\.com\/([\w.-]+)\/([\w.-]+)/i.exec(value) || /^([\w.-]+)\/([\w.-]+)$/.exec(value);
  return m ? `${m[1]}/${m[2].replace(/\.git$/i, "")}` : "";
}

/**
 * The install string: npx or uvx only for a checked package, else git clone, else a link to the source.
 * Never guess a package from the repository's name: `github-mcp-server` on npm is not GitHub's (CP143).
 */
export function deriveInstall({ name, source_repo, source_url }, checked = CHECKED) {
  const repo = githubRepo(source_url) || githubRepo(source_repo);
  const row = checked[`mcps/${name}`];
  if (row?.match && repo && row.repository === repo.toLowerCase()) {
    if (row.command === "npx") return `npx -y ${row.package}`;
    if (row.command === "uvx") return `uvx ${row.package}`;
  }
  // Git clones a repository, not a folder link or a website.
  const otherHost = /^https?:\/\/(?:www\.)?(?:gitlab\.com|codeberg\.org|bitbucket\.org)\//i.test(source_url);
  const cloneUrl = otherHost ? source_url.replace(/\/-\/.*$/, "") : repo && `https://github.com/${repo}`;
  if (cloneUrl) return `# git clone --depth 1 ${cloneUrl}\n# See source for mcpServers config block`;
  if (source_url) return `# No install command on file. See ${source_url}`;
  return "# No source available. Check the brain page for details";
}

function generateMcpJson(entry) {
  return JSON.stringify(
    {
      name: entry.name,
      description: entry.description || entry.name,
      source_repo: entry.source_repo,
      source_url: entry.source_url,
      install: deriveInstall(entry),
    },
    null,
    2,
  );
}

// ── Catalog card generation ───────────────────────────────────────────────────

function generateCatalogCard(entry) {
  return `---
name: ${entry.name}
type: ${entry.type}
source_repo: ${entry.source_repo}
source_url: ${entry.source_url}
license: ${entry.license}
---
# ${entry.name}

${entry.description || "No description available."}

**Source:** ${entry.source_url || (entry.source_repo ? `https://github.com/${entry.source_repo}` : "unknown")}

> Generated from the Armory catalog. Full metadata lives in \`brain/components/${entry.type}/${entry.slug}.md\`.
`;
}

// ── README generators ─────────────────────────────────────────────────────────

function mcpReadme(count, when) {
  return `# mcps/: ${count.toLocaleString("en-US")} MCP server install configs

${stampLine(when)}

Each \`<slug>.json\` is a minimal install config:
\`\`\`json
{
  "name": "…",
  "description": "…",
  "source_repo": "owner/repo",
  "source_url": "https://…",
  "install": "npx -y <package>   # or git clone …"
}
\`\`\`

**Full metadata** (description, maturity, tags, cli_compat) → \`brain/components/mcps/<slug>.md\`

This directory is **generated** by \`ingest/surface.mjs\`. Do not hand-edit.
Run \`node ingest/surface.mjs --apply\` to rebuild.
`;
}

function typeReadme(type, count, when) {
  return `# ${type}/: ${count.toLocaleString("en-US")} components (catalog view)

${stampLine(when)}

Each \`<slug>.md\` is a slim install card generated from \`brain/components/${type}/\`.

**Full metadata** → \`brain/components/${type}/<slug>.md\`

This directory is **generated** by \`ingest/surface.mjs\`. Do not hand-edit.
Run \`node ingest/surface.mjs --apply\` to rebuild.
`;
}

// ── main ──────────────────────────────────────────────────────────────────────

async function main() {
  if (DRY_RUN) {
    console.log("surface.mjs — DRY RUN (pass --apply to write)\n");
  } else {
    console.log("surface.mjs — APPLY mode\n");
  }

  const counts = {};
  const when = generatedAt();
  console.log(`catalog.json generated_at ${when}: every README states it`);
  if (!DRY_RUN) writeFileSync(join(ROOT, "README.md"), stampTopReadme(when), "utf8");

  // ── MCPs ────────────────────────────────────────────────────────────────────

  console.log("Loading brain/components/mcps/ …");
  const mcpEntries = loadBrainType("mcps");
  const mcpDir = join(ROOT, "mcps");
  if (!DRY_RUN) {
    resetDir(mcpDir);
    for (const entry of mcpEntries) {
      writeFileSync(join(mcpDir, `${entry.slug}.json`), generateMcpJson(entry), "utf8");
    }
    writeFileSync(join(mcpDir, "README.md"), mcpReadme(mcpEntries.length, when), "utf8");
  }
  counts.mcp = mcpEntries.length;
  console.log(`  mcps: ${mcpEntries.length} files`);

  // ── Catalog-only types ───────────────────────────────────────────────────────

  for (const type of CATALOG_TYPES) {
    if (REAL_FILE_TYPES.has(type)) {
      console.log(`  SKIP ${type} (real-file type, already at root)`);
      continue;
    }
    console.log(`Loading brain/components/${type}/ …`);
    const entries = loadBrainType(type);
    // Use type as-is for root folder name
    const typeDir = join(ROOT, type);
    if (!DRY_RUN) {
      resetDir(typeDir);
      for (const entry of entries) {
        writeFileSync(join(typeDir, `${entry.slug}.md`), generateCatalogCard(entry), "utf8");
      }
      if (entries.length > 0) {
        writeFileSync(join(typeDir, "README.md"), typeReadme(type, entries.length, when), "utf8");
      }
    }
    counts[type] = entries.length;
    console.log(`  ${type}: ${entries.length} files`);
  }

  // ── summary ──────────────────────────────────────────────────────────────────

  const total = Object.values(counts).reduce((a, b) => a + b, 0);
  console.log("\n════════════════════════════════════════════════");
  console.log("  surface.mjs — " + (DRY_RUN ? "DRY RUN" : "APPLIED"));
  console.log("════════════════════════════════════════════════");
  for (const [k, v] of Object.entries(counts)) {
    console.log(`  ${k.padEnd(20)} ${v.toLocaleString()}`);
  }
  console.log("  ──────────────────────────────────────────");
  console.log(`  TOTAL                ${total.toLocaleString()}`);
  console.log("════════════════════════════════════════════════\n");

  if (DRY_RUN) console.log("Run with --apply to write files.\n");
}

if (import.meta.url === `file://${process.argv[1]}`) main().catch((e) => { console.error(e); process.exit(1); });
