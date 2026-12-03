#!/usr/bin/env node
// Component ML-MONITORING crawler. Curated list of the PRODUCTION / POST-DEPLOYMENT
// monitoring tools an ML platform (and the agent harness built on top of it) uses to
// WATCH a live model and the data feeding it for drift, degradation, and quality
// regressions AFTER it has shipped. This is the OBSERVE-production layer — the exact
// lifecycle complement to experiment tracking (A20), which observes the TRAINING
// runs: these tools observe the deployed model/pipeline instead. Two tiers: model-
// monitoring & drift detection (detect when live inputs/predictions diverge from the
// training distribution, or estimate real-world performance without labels) and data
// observability / data-quality monitoring (validate and watch the datasets flowing
// through pipelines so bad data never silently reaches a model). Nothing across the
// 12 categories captured this layer as a first-class component: `observability`
// holds LLM-tracing (Langfuse, LangSmith, Helicone), statuslines, and APM — but NO
// production ML-monitoring, drift-detection, or data-observability tool. These
// appear in the catalog only as unrelated MCPs/skills (type-scoped) or not at all.
// Zero network calls — records are embedded for determinism.
//
// Run:
//   node ingest/crawl-mlmonitoring.mjs           # dry-run
//   node ingest/crawl-mlmonitoring.mjs --apply   # write to incoming/mlmonitoring/
import { mkdirSync, writeFileSync, existsSync, rmSync } from "node:fs";
import { join, dirname } from "node:path";
import { fileURLToPath } from "node:url";
import { toMarkdown, slugify } from "./crawl.mjs";
import { parseFrontmatter } from "./catalog.mjs";

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..");
const INCOMING = join(ROOT, "incoming");
const VERIFIED_AT = "2026-05-27";
const SOURCE_NAME = "mlmonitoring";

// --- Shared helpers (mirrors crawl-featurestore.mjs) -------------------------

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
// tags }. All entries are real open-source production-monitoring / drift-detection
// / data-observability tools with real GitHub repos. Titles slugify disjoint from
// the existing observability list and from each other. Licenses stated only where
// confidently verified; `unknown` where a project has relicensed or its terms are
// not confidently known (honest provenance over a guess). The same names appear
// elsewhere only as unrelated `mcps`/`skills`, which are type-scoped, so there is
// no clash in `observability`.

const records = [
  // --- Tier 1: model monitoring & drift detection (post-deployment) ----------
  {
    title: "Evidently",
    repo: "evidentlyai/evidently",
    url: "https://github.com/evidentlyai/evidently",
    description: "An open-source library to evaluate, test, and monitor ML and LLM-powered systems in production: it computes data drift, prediction drift, data-quality, and model-performance metrics, renders interactive reports and test suites, and powers monitoring dashboards over live inference logs.",
    license: "Apache-2.0",
    tier: "model",
    tags: ["data-drift", "model-performance", "reports", "test-suites"],
  },
  {
    title: "NannyML",
    repo: "NannyML/nannyml",
    url: "https://github.com/NannyML/nannyml",
    description: "A library for post-deployment monitoring that estimates a model's real-world performance WITHOUT ground-truth labels, detects univariate and multivariate data drift, and flags the drift that actually impacts outcomes so teams know when a model has silently degraded.",
    license: "Apache-2.0",
    tier: "model",
    tags: ["performance-estimation", "unlabeled", "concept-drift", "degradation"],
  },
  {
    title: "whylogs",
    repo: "whylabs/whylogs",
    url: "https://github.com/whylabs/whylogs",
    description: "An open-source data-logging library that captures lightweight statistical profiles of datasets and ML inputs/outputs, enabling drift detection, data-quality checks, and continuous monitoring of pipelines without moving or storing the raw data.",
    license: "Apache-2.0",
    tier: "model",
    tags: ["data-logging", "profiles", "drift-detection", "lightweight"],
  },
  {
    title: "Deepchecks",
    repo: "deepchecks/deepchecks",
    url: "https://github.com/deepchecks/deepchecks",
    description: "A testing and monitoring package for ML models and data that runs suites of checks for data integrity, train/test distribution shift, and model performance, and continuously monitors tabular and LLM applications in production for drift and quality regressions.",
    license: "AGPL-3.0",
    tier: "model",
    tags: ["test-suites", "data-integrity", "distribution-shift", "llm-monitoring"],
  },
  {
    title: "Alibi Detect",
    repo: "SeldonIO/alibi-detect",
    url: "https://github.com/SeldonIO/alibi-detect",
    description: "A library focused on outlier, adversarial, and drift detection for tabular, text, image, and time-series data, offering online and offline detectors that flag when production inputs diverge from the data a model was trained on.",
    license: "unknown",
    tier: "model",
    tags: ["drift-detection", "outlier-detection", "adversarial", "online-offline"],
  },
  {
    title: "Frouros",
    repo: "IFCA-Advanced-Computing/frouros",
    url: "https://github.com/IFCA-Advanced-Computing/frouros",
    description: "A Python library for drift detection in machine-learning systems that implements a broad catalog of concept-drift and data-drift algorithms, in both streaming and batch modes, so deployed models can be watched for distribution change over time.",
    license: "unknown",
    tier: "model",
    tags: ["drift-detection", "concept-drift", "streaming", "algorithms"],
  },
  {
    title: "TorchDrift",
    repo: "torchdrift/torchdrift",
    url: "https://github.com/torchdrift/torchdrift",
    description: "A drift-detection library for PyTorch that adds distribution-shift tests to deployed deep-learning models, computing drift scores on model inputs or internal features so production monitoring can catch when live data no longer matches training.",
    license: "unknown",
    tier: "model",
    tags: ["pytorch", "drift-detection", "distribution-shift", "deep-learning"],
  },

  // --- Tier 2: data observability / data-quality monitoring -------------------
  {
    title: "Great Expectations",
    repo: "great-expectations/great_expectations",
    url: "https://github.com/great-expectations/great_expectations",
    description: "A data-quality framework that lets teams declare 'expectations' about datasets, then validate, document, and profile data as it flows through pipelines, surfacing data-quality failures and distribution changes before they reach a model.",
    license: "Apache-2.0",
    tier: "data",
    tags: ["data-validation", "expectations", "profiling", "pipelines"],
  },
  {
    title: "Soda Core",
    repo: "sodadata/soda-core",
    url: "https://github.com/sodadata/soda-core",
    description: "An open-source data-reliability tool that tests and monitors data quality using human-readable checks (SodaCL), scanning warehouses and pipelines for missing, invalid, duplicate, or anomalous data and alerting when datasets break their contracts.",
    license: "Apache-2.0",
    tier: "data",
    tags: ["data-quality", "data-reliability", "checks", "warehouse"],
  },
  {
    title: "Pandera",
    repo: "unionai-oss/pandera",
    url: "https://github.com/unionai-oss/pandera",
    description: "A statistical data-validation library for pandas, Polars, and other dataframes that defines schemas and checks for column types, ranges, and distributions, catching data-quality and drift issues at the dataframe boundary of training and inference pipelines.",
    license: "MIT",
    tier: "data",
    tags: ["dataframe-validation", "schemas", "pandas", "polars"],
  },
  {
    title: "Elementary Data",
    repo: "elementary-data/elementary",
    url: "https://github.com/elementary-data/elementary",
    description: "A data observability tool for dbt that monitors data quality, freshness, volume, and schema changes directly from your warehouse, detecting anomalies and pipeline regressions and reporting them so the data feeding models stays trustworthy.",
    license: "Apache-2.0",
    tier: "data",
    tags: ["data-observability", "dbt", "freshness", "anomaly-detection"],
  },
];

// Human-readable description of each tier for the stub body.
const TIER_BLURB = {
  model: "model monitoring & drift detection — it watches a DEPLOYED model for distribution shift, detecting when live inputs or predictions diverge from the training data (or estimating real-world performance without labels) so silent degradation is caught",
  data: "data observability / data-quality monitoring — it validates and watches the DATASETS flowing through pipelines, catching missing, invalid, anomalous, or drifting data before it ever reaches a model",
};

// --- Adapter ------------------------------------------------------------------

function mlmonitoringAdapter() {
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
      const tierBlurb = TIER_BLURB[item.tier] || "a production ML-monitoring component";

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
          tags: ["ml-monitoring", "drift-detection", "observability", "mlops", ...(item.tags || [])],
        },
        body:
          `## What it is\n${desc}\n\n` +
          `## When to use it\nReach for ${item.title} when you need to MONITOR what is already running: it is ${tierBlurb}. It sits at the observe-production stage of the model lifecycle — train / fine-tune (A16) -> serve -> track training runs (A20, the observe-TRAINING complement) -> monitor live model + data (this) -> alert / retrain. Distinct from the LLM-tracing tools already in observability (Langfuse, LangSmith, Helicone), which trace an agent's runtime inference CALLS: these watch the statistical health of the deployed model and the data feeding it.\n\n` +
          `## How to install / invoke\nSee the source repo or docs at ${sourceUrl}.\n\n` +
          `## Notes\nListed from Armory's ML-monitoring observability list — the post-deployment substrate that watches a live model and its input data for drift, degradation, and quality regressions. Appears elsewhere in the catalog only as unrelated MCPs/skills (type-scoped), never as the monitoring tool itself in observability. Verified ${VERIFIED_AT}.`,
      };
    },
  };
}

// --- runCollection (mirrors crawl-featurestore.mjs) --------------------------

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
    const adapter = mlmonitoringAdapter();
    const written = await runCollection(adapter, { dryRun });
    if (written.length === 0) {
      console.error("[mlmonitoring] No stubs produced — check records array.");
      process.exit(1);
    }
    // Spot-check: print sample slugs from beginning, middle, end.
    const samples = [written[0], written[Math.floor(written.length / 2)], written[written.length - 1]];
    for (const s of samples) console.log(`[mlmonitoring] sample: ${s.frontmatter.name}`);
  } catch (err) {
    console.error(`[mlmonitoring] FATAL: ${err.message}`);
    process.exit(1);
  }
}

if (import.meta.url === `file://${process.argv[1]}`) main(process.argv);
