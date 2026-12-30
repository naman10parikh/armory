#!/usr/bin/env node
// Component GOOSE-RECIPES crawler. Reads the recipe cookbook in aaif-goose/goose (goose-docs.ai/recipes) and
// emits one `workflows` stub per recipe into incoming/gooserecipes/. A recipe is one YAML file that packages a
// task for the goose agent: its prompt, its parameters and the MCP extensions it may use.
// goose itself is already a row (`aaif-goose-goose`); these point at the recipe files inside its repository.
//
// Left out: a recipe whose description only repeats its title or is under DESC_MIN characters, and EXCLUDED below.
// The subrecipes/ folder is not listed: those files are parts, named on the recipe that calls them.
// `stars` stays null: the repository's count is not any single recipe's.
//
// Run:
//   node ingest/crawl-gooserecipes.mjs           # dry-run
//   node ingest/crawl-gooserecipes.mjs --apply   # write to incoming/gooserecipes/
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
const SOURCE_NAME = "gooserecipes";
const REPO = "aaif-goose/goose";
const REPO_URL = `https://github.com/${REPO}`;
const RECIPES = "documentation/src/pages/recipes/data/recipes";
const RAW_URL = `https://raw.githubusercontent.com/${REPO}/main/${RECIPES}`;
const LICENSE = "Apache-2.0";
const DESC_MIN = 30;
const DESC_MAX = 300;
const EXCLUDED = new Set([
  "maverick-behavioral-adaptation", // a front for one vendor's MCP server, not a workflow
  "ralph-review", "ralph-work", // phases that only ralph-loop.sh runs
  "sunno-song-format-generator", // song prompts, not agent work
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

// The recipes use a small part of YAML, so this reads just that: top-level keys, each with the lines under it.
function readBlocks(yaml) {
  const blocks = {};
  let key = null;
  for (const line of yaml.split(/\r?\n/)) {
    const m = /^([a-z_]+):(.*)$/.exec(line);
    if (m) blocks[key = m[1]] = [m[2]];
    else if (key) blocks[key].push(line);
  }
  return blocks;
}

function unquote(s) {
  const t = s.trim();
  return scrub(/^"(.*)"$/.exec(t)?.[1].replace(/\\"/g, '"') ?? /^'(.*)'$/.exec(t)?.[1].replace(/''/g, "'") ?? t);
}

// A one-line value, or a `>` / `|` block folded to one line.
function text(block = [""]) {
  return /^\s*[>|][+-]?\s*$/.test(block[0]) ? scrub(block.slice(1).join(" ")) : unquote(block.join(" "));
}

// The entries of a list of maps: one object of `key: value` pairs per `- `, nested keys left out.
function entries(block = []) {
  const out = [];
  let dash = -1;
  for (const line of block.slice(1)) {
    const item = /^(\s*)- (\w+):\s*(.*)$/.exec(line);
    if (item && (dash === -1 || item[1].length === dash)) {
      dash = item[1].length;
      out.push({ [item[2]]: unquote(item[3]) });
      continue;
    }
    const field = /^(\s*)(\w+):\s*(.+)$/.exec(line);
    if (field && out.length && field[1].length === dash + 2) out.at(-1)[field[2]] = unquote(field[3]);
  }
  return out;
}

function readRecipe(id, yaml) {
  const b = readBlocks(yaml);
  return {
    id,
    title: text(b.title),
    // One description names a parameter as a template: "for {{ target_audience }}".
    description: text(b.description).replace(/\{\{\s*(\w+)\s*\}\}/g, (_, k) => `your ${k.replace(/_/g, " ")}`),
    activities: (b.activities || []).map((l) => /^\s*- (.+)$/.exec(l)?.[1]).filter(Boolean).map(unquote),
    // `user_prompt` parameters are asked for at the start of the run, so only `required` ones go on the command.
    params: entries(b.parameters).filter((p) => p.requirement === "required" && !p.default),
    extensions: entries(b.extensions),
    subrecipes: entries(b.sub_recipes).map((s) => s.path.replace(/^\.\//, "")),
  };
}

const bare = (s) => s.toLowerCase().replace(/[^a-z0-9]/g, "");
function isWorkflow(rec) {
  return !EXCLUDED.has(rec.id) && rec.description.length >= DESC_MIN &&
    bare(rec.description) !== bare(rec.title);
}

// --- Adapter -----------------------------------------------------------------

function gooserecipesAdapter() {
  return {
    name: SOURCE_NAME,

    async fetch() {
      const tmp = mkdtempSync(join(tmpdir(), "gooserecipes-"));
      try {
        // The repository is large; a sparse clone brings only the recipes.
        execFileSync("git", ["clone", "--quiet", "--depth", "1", "--filter=blob:none", "--sparse", REPO_URL, tmp], { stdio: "pipe" });
        execFileSync("git", ["-C", tmp, "sparse-checkout", "set", RECIPES], { stdio: "pipe" });
        const dir = join(tmp, RECIPES);
        const all = readdirSync(dir).sort().filter((f) => f.endsWith(".yaml"))
          .map((f) => readRecipe(f.slice(0, -5), readFileSync(join(dir, f), "utf8")));
        for (const rec of all) {
          if (!rec.title || !rec.description) throw new Error(`unreadable recipe: ${rec.id} (no title or description)`);
          for (const s of rec.subrecipes) if (!existsSync(join(dir, s))) throw new Error(`${rec.id} calls a missing ${s}`);
        }
        const kept = all.filter(isWorkflow);
        console.log(`[${SOURCE_NAME}] ${all.length} recipes, ${kept.length} kept`);
        console.log(`[${SOURCE_NAME}] left out: ${all.filter((r) => !kept.includes(r)).map((r) => r.id).join(", ")}`);
        return kept;
      } finally {
        rmSync(tmp, { recursive: true, force: true });
      }
    },

    toComponent(rec) {
      const url = `${REPO_URL}/blob/main/${RECIPES}/${rec.id}.yaml`;
      const what = `${rec.title}, a goose recipe. ${rec.description.replace(/[.\s]*$/, ".")}`;
      const files = [`${rec.id}.yaml`, ...rec.subrecipes];
      const params = rec.params.map((p) => ` --params ${p.key}="<${p.key}>"`).join("");
      // Anything not built into goose is a program the recipe starts, so the reader is told which.
      const external = rec.extensions.filter((e) => e.cmd || e.uri);
      return {
        frontmatter: {
          name: slugify(`goose-${rec.id}`),
          type: "workflows",
          description: clip(what, DESC_MAX),
          source_repo: REPO,
          source_url: url,
          license: LICENSE,
          cli_compat: [], // goose runs these, and it is not one of the listed CLIs
          maturity: "beta",
          stars: null,
          eval_score: null,
          verified_at: VERIFIED_AT,
          related: ["aaif-goose-goose"],
          tags: ["workflows", "goose", "recipe"],
        },
        body:
          `## What it is\n${what}\n\n` +
          `## When to use it\nWhen you run goose and want this done as one repeatable command.` +
          `${rec.activities.length ? ` What it covers:\n\n${rec.activities.map((a) => `- ${a}`).join("\n")}` : ""}\n\n` +
          `## How to install / invoke\nWith [goose](${REPO_URL}) installed:\n\n\`\`\`bash\n` +
          `${files.map((f) => `curl -fsSL --create-dirs -o ${f} ${RAW_URL}/${f}`).join("\n")}\n` +
          `goose run --recipe ${rec.id}.yaml${params}\n\`\`\`\n\n` +
          `## Notes\nFrom the community recipe cookbook in ${REPO}, which is kept as an archive and takes no new recipes. ` +
          `Read the recipe before running it: goose acts on your files and shell.` +
          `${external.length ? ` It also starts ${external.map((e) => `\`${e.name}\` (${e.uri || `through \`${e.cmd}\``})`).join(" and ")}.` : ""}`,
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
    const written = await runCollection(gooserecipesAdapter(), { dryRun });
    if (written.length === 0) throw new Error("no stubs produced; check the source layout");
    console.log(`[${SOURCE_NAME}] sample: ${written[0].frontmatter.name}`);
  } catch (err) {
    console.error(`[${SOURCE_NAME}] FATAL: ${err.message}`);
    process.exit(1);
  }
}

if (import.meta.url === `file://${process.argv[1]}`) main(process.argv);
