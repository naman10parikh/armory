#!/usr/bin/env node
// Component feature-store crawler. Curated list of the ML FEATURE-STORE / FEATURE-
// PLATFORM systems an agent harness (and the ML platform behind it) uses to DEFINE,
// MATERIALIZE, VERSION, and SERVE the features a model consumes at train and serve
// time. This is the FEATURE layer — the substrate that sits between raw data and
// both training and inference: it transforms raw sources into reusable feature
// definitions, computes them consistently offline (for training) and online (for
// low-latency serving), and guarantees train/serve parity so a model sees the same
// feature values in production as it did during training. Nothing across the 12
// categories captured this layer as a first-class component: the catalog already
// has the DATA-PRODUCE side (data curation, A18), the TRAIN side (training
// frameworks, A16), the OBSERVE-training side (experiment tracking), the SERVE side
// (inference engines), and the retrieval substrate (vector DBs, embeddings) — but
// nothing that DEFINES and SERVES the features themselves. Feature stores appear in
// the catalog only as MCP server WRAPPERS (feast-mcp, tecton-mcp), never as the
// PLATFORMS. Zero network calls — records are embedded for determinism.
//
// Run:
//   node ingest/crawl-featurestore.mjs           # dry-run
//   node ingest/crawl-featurestore.mjs --apply   # write to incoming/featurestore/
import { mkdirSync, writeFileSync, existsSync, rmSync, realpathSync } from "node:fs";
import { join, dirname } from "node:path";
import { fileURLToPath } from "node:url";
import { toMarkdown, slugify } from "./crawl.mjs";
import { parseFrontmatter } from "./catalog.mjs";

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..");
const INCOMING = join(ROOT, "incoming");
const VERIFIED_AT = "2026-05-27";
const SOURCE_NAME = "featurestore";

// --- Shared helpers (mirrors crawl-exptrack.mjs) -----------------------------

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
// tags }. All entries are real, actively maintained open-source ML feature-store
// / feature-platform systems with real GitHub repos. Titles slugify disjoint from
// the existing infrastructure list and from each other; the same names appear
// elsewhere only as `mcps` wrappers, which are type-scoped, so there is no clash
// in `infrastructure`.

const records = [
  // --- Tier 1: feature stores (define, materialize, serve features; offline+online)
  {
    title: "Feast",
    repo: "feast-dev/feast",
    url: "https://github.com/feast-dev/feast",
    description: "An open-source feature store that defines features once and serves them consistently to training and online inference, managing an offline store for historical point-in-time-correct training data and an online store for low-latency serving.",
    license: "Apache-2.0",
    tier: "store",
    tags: ["offline-store", "online-store", "point-in-time", "serving"],
  },
  {
    title: "Featureform",
    repo: "featureform/featureform",
    url: "https://github.com/featureform/featureform",
    description: "A virtual feature store that turns existing data infrastructure into a feature registry: define features, labels, and training sets as versioned, named resources backed by your own offline and online stores, with lineage and governance.",
    license: "MPL-2.0",
    tier: "store",
    tags: ["virtual-feature-store", "registry", "lineage", "versioning"],
  },
  {
    title: "Hopsworks",
    repo: "logicalclocks/hopsworks",
    url: "https://github.com/logicalclocks/hopsworks",
    description: "A data-intensive AI platform with a feature store at its core: author feature groups and feature views, compute them in batch or streaming, and serve them online with sub-millisecond latency while guaranteeing train/serve consistency.",
    license: "AGPL-3.0",
    tier: "store",
    tags: ["feature-groups", "streaming", "online-serving", "train-serve-parity"],
  },
  {
    title: "OpenMLDB",
    repo: "4paradigm/OpenMLDB",
    url: "https://github.com/4paradigm/OpenMLDB",
    description: "An open-source feature platform that provides a consistent SQL-based feature-computation engine for both offline training and online serving, eliminating train/serve skew by running the same feature scripts in batch and real time.",
    license: "Apache-2.0",
    tier: "store",
    tags: ["sql-features", "online-offline-consistency", "real-time", "database"],
  },
  {
    title: "FeatHub",
    repo: "alibaba/feathub",
    url: "https://github.com/alibaba/feathub",
    description: "A stream-and-batch feature engineering platform from Alibaba that lets you declare feature definitions in Python, then compute and materialize them via Flink or local processors for both model training and real-time online inference.",
    license: "Apache-2.0",
    tier: "store",
    tags: ["stream-batch", "flink", "python", "materialization"],
  },

  // --- Tier 2: feature-engineering / transformation engines (compute pipelines) --
  {
    title: "Chronon",
    repo: "airbnb/chronon",
    url: "https://github.com/airbnb/chronon",
    description: "Airbnb's feature-engineering platform that computes features from any data source — batch and streaming — and serves them with guaranteed online/offline consistency, backfilling training data with point-in-time-correct aggregations.",
    license: "Apache-2.0",
    tier: "engine",
    tags: ["aggregations", "backfill", "streaming", "online-offline-consistency"],
  },
  {
    title: "Feathr",
    repo: "feathr-ai/feathr",
    url: "https://github.com/feathr-ai/feathr",
    description: "An enterprise feature-engineering and feature-store framework (originally from LinkedIn) that defines features declaratively, computes them on Spark for training, materializes them to online stores, and registers them for discovery and reuse.",
    license: "Apache-2.0",
    tier: "engine",
    tags: ["spark", "declarative", "materialization", "registry"],
  },
  {
    title: "Butterfree",
    repo: "quintoandar/butterfree",
    url: "https://github.com/quintoandar/butterfree",
    description: "A Python library for building feature pipelines that transform raw data into feature sets and load them into offline and online feature stores, providing the ETL layer that keeps batch and real-time feature values in sync.",
    license: "Apache-2.0",
    tier: "engine",
    tags: ["etl", "pipelines", "spark", "feature-sets"],
  },
];

// Human-readable description of each tier for the stub body.
const TIER_BLURB = {
  store: "a feature store — it defines features once and serves them to both training (offline, point-in-time-correct) and online inference (low-latency), guaranteeing train/serve parity and acting as a versioned registry for reusable features",
  engine: "a feature-engineering / transformation engine — it computes features from batch and streaming sources and materializes them into offline and online stores, keeping training data and serving values consistent",
};

// --- Adapter ------------------------------------------------------------------

function featurestoreAdapter() {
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
      const tierBlurb = TIER_BLURB[item.tier] || "a feature-store infrastructure component";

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
          tags: ["feature-store", "feature-platform", "mlops", "train-serve-parity", ...(item.tags || [])],
        },
        body:
          `## What it is\n${desc}\n\n` +
          `## When to use it\nReach for ${item.title} when you need to DEFINE, MATERIALIZE, and SERVE the features a model consumes: it is ${tierBlurb}. It sits at the feature stage of the model lifecycle — curate data (A18) -> engineer + serve features (this) -> train / fine-tune (A16) -> track runs -> serve -> route -> orchestrate -> agent.\n\n` +
          `## How to install / invoke\nSee the source repo or docs at ${sourceUrl}.\n\n` +
          `## Notes\nListed from Armory's feature-store infrastructure list — the feature-platform substrate that defines and serves the features a model consumes, with offline/online consistency. Distinct from the data-curation tools (which build training corpora) and the vector DBs (which store embeddings for retrieval): a feature store serves structured model features with train/serve parity. Appears elsewhere in the catalog only as an MCP wrapper, not as the platform itself. Verified ${VERIFIED_AT}.`,
      };
    },
  };
}

// --- runCollection (mirrors crawl-exptrack.mjs) ------------------------------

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
    const adapter = featurestoreAdapter();
    const written = await runCollection(adapter, { dryRun });
    if (written.length === 0) {
      console.error("[featurestore] No stubs produced — check records array.");
      process.exit(1);
    }
    // Spot-check: print sample slugs from beginning, middle, end.
    const samples = [written[0], written[Math.floor(written.length / 2)], written[written.length - 1]];
    for (const s of samples) console.log(`[featurestore] sample: ${s.frontmatter.name}`);
  } catch (err) {
    console.error(`[featurestore] FATAL: ${err.message}`);
    process.exit(1);
  }
}

if (process.argv[1] && fileURLToPath(import.meta.url) === realpathSync(process.argv[1])) main(process.argv);
