#!/usr/bin/env node
// Component RAG-ENGINE crawler. Curated list of end-to-end RETRIEVAL-AUGMENTED-
// GENERATION engines / frameworks — the layer that COMPOSES the RAG primitives
// (chunking + embeddings + a vector store + a reranker + an LLM) into a working
// ingest -> retrieve -> generate Q&A/search system you can point at a corpus and
// query. This is cleanly DISTINCT from the primitive layers already catalogued in
// `infrastructure`: the data layer (crawl-vectordb: Qdrant/Weaviate/Milvus/…), the
// embedding layer (crawl-embeddings: BGE/Sentence-Transformers/…), the reranking
// layer (crawl-rerankers: Cohere Rerank/BGE-reranker/…), and the document-parsing /
// chunking layer (crawl-docparse: Unstructured/Docling/Marker/…). A RAG engine is
// the ORCHESTRATOR that wires those stages together. It is also distinct from the
// general agent FRAMEWORKS in crawl-frameworks (LangChain/LlamaIndex/Haystack):
// those are broad agent/LLM app toolkits, whereas these are retrieval-first systems
// whose primary job is grounded Q&A/search over your documents. The call path:
// corpus -> (parse/chunk) -> (embed) -> vector/graph store -> retrieve+rerank ->
// LLM answer with citations — a RAG engine owns that whole pipeline. Nothing across
// the 12 categories captured this layer: GraphRAG appears only as one `memory`
// detail page and incidentally inside crawl-docparse/crawl-graphdb; RAGFlow, R2R,
// Onyx, kotaemon, Quivr, Verba, llmware, Cognita, LightRAG and the rest have zero
// footprint as a RAG engine in `infrastructure`. Zero network calls — records are
// embedded for determinism.
//
// Run:
//   node ingest/crawl-rag.mjs           # dry-run (prints stubs, no writes)
//   node ingest/crawl-rag.mjs --apply   # write to incoming/rag/
import { mkdirSync, writeFileSync, existsSync, rmSync } from "node:fs";
import { join, dirname } from "node:path";
import { fileURLToPath } from "node:url";
import { toMarkdown, slugify } from "./crawl.mjs";
import { parseFrontmatter } from "./catalog.mjs";

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..");
const INCOMING = join(ROOT, "incoming");
const VERIFIED_AT = "2026-05-27";
const SOURCE_NAME = "rag";

// --- Shared helpers (mirrors crawl-guigrounding.mjs) -------------------------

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
// tags }. All entries are real, broadly-known RAG engines with real GitHub repos.
// Titles slugify disjoint from the existing infrastructure list and from each
// other (verified). Licenses stated only where confidently verified; `unknown`
// where a project mixes code licenses or its terms are not confidently known
// (honest provenance over a guess).

const records = [
  // --- Tier 1: end-to-end RAG applications (point it at a corpus, chat/search) ---
  {
    title: "RAGFlow",
    repo: "infiniflow/ragflow",
    url: "https://github.com/infiniflow/ragflow",
    description: "An open-source RAG engine built around deep document understanding: it parses complex, heterogeneous documents (PDF, tables, figures, scans) into clean chunks, indexes them, and serves grounded, citation-backed answers, with a visual pipeline and template-based chunking.",
    license: "Apache-2.0",
    tier: "app",
    tags: ["document-understanding", "citations", "visual-pipeline", "chunking"],
  },
  {
    title: "Onyx",
    repo: "onyx-dot-app/onyx",
    url: "https://github.com/onyx-dot-app/onyx",
    description: "An open-source enterprise question-answering and search platform (formerly Danswer) that connects to 40+ knowledge sources (Slack, Google Drive, Confluence, GitHub, …), keeps them synced, and answers questions over company documents with permissions-aware retrieval and cited generative answers.",
    license: "MIT",
    tier: "app",
    tags: ["enterprise-search", "connectors", "permissions-aware", "danswer"],
  },
  {
    title: "kotaemon",
    repo: "Cinnamon/kotaemon",
    url: "https://github.com/Cinnamon/kotaemon",
    description: "An open-source, clean-UI RAG tool for chatting with your documents end to end: it ships a document QA interface with hybrid retrieval, multi-modal parsing, inline citations and a configurable pipeline, usable both by end users out of the box and by developers as a customizable RAG framework.",
    license: "Apache-2.0",
    tier: "app",
    tags: ["document-qa", "clean-ui", "hybrid-retrieval", "citations"],
  },
  {
    title: "Quivr",
    repo: "QuivrHQ/quivr",
    url: "https://github.com/QuivrHQ/quivr",
    description: "An opinionated RAG framework for building a GenAI 'second brain' and document assistants, exposing a simple API to ingest files, websites and data sources into a retrieval store and query them with an LLM, handling parsing, embedding, storage and retrieval so you focus on the product.",
    license: "Apache-2.0",
    tier: "app",
    tags: ["second-brain", "assistant", "ingestion-api", "opinionated"],
  },
  {
    title: "Verba",
    repo: "weaviate/Verba",
    url: "https://github.com/weaviate/Verba",
    description: "The 'Golden RAGtriever' — an open-source, end-to-end RAG application on top of Weaviate that provides a ready UI and modular pipeline for importing documents, chunking, embedding, hybrid retrieval and generating cited answers, with pluggable readers, chunkers, embedders and generators.",
    license: "BSD-3-Clause",
    tier: "app",
    tags: ["weaviate", "modular-pipeline", "hybrid-retrieval", "ui"],
  },
  {
    title: "RAGApp",
    repo: "ragapp/ragapp",
    url: "https://github.com/ragapp/ragapp",
    description: "A no-code way to deploy an Agentic RAG application in Docker: a configurable admin UI lets you pick models and connect data sources, then serves a chat endpoint, giving teams an enterprise-deployable RAG service (built on LlamaIndex) without writing pipeline code.",
    license: "Apache-2.0",
    tier: "app",
    tags: ["no-code", "agentic-rag", "docker", "deployable"],
  },
  {
    title: "swirl-search",
    repo: "swirlai/swirl-search",
    url: "https://github.com/swirlai/swirl-search",
    description: "An open-source AI search and RAG platform that federates a single query across many existing search engines, databases and SaaS sources without moving the data, then re-ranks and synthesizes a unified, cited answer with an LLM over the retrieved results.",
    license: "Apache-2.0",
    tier: "app",
    tags: ["federated-search", "metasearch", "re-ranking", "unified-answer"],
  },

  // --- Tier 2: RAG frameworks / libraries (compose a pipeline in code) ----------
  {
    title: "R2R",
    repo: "SciPhi-AI/R2R",
    url: "https://github.com/SciPhi-AI/R2R",
    description: "A production-ready RAG system exposed as a RESTful service: it handles multimodal ingestion, hybrid (vector + keyword + knowledge-graph) retrieval, agentic reasoning over retrieved context, and user/document management, so you get a complete 'RAG engine as a server'.",
    license: "MIT",
    tier: "framework",
    tags: ["restful", "hybrid-retrieval", "agentic", "production"],
  },
  {
    title: "llmware",
    repo: "llmware-ai/llmware",
    url: "https://github.com/llmware-ai/llmware",
    description: "A unified framework for building enterprise RAG pipelines with small, specialized models: it bundles document ingestion/parsing, embedding and retrieval, prompt management, and a library of compact task models (extraction, classification, SQL), targeting private, cost-efficient RAG.",
    license: "Apache-2.0",
    tier: "framework",
    tags: ["enterprise", "small-models", "private", "pipeline"],
  },
  {
    title: "Cognita",
    repo: "truefoundry/cognita",
    url: "https://github.com/truefoundry/cognita",
    description: "A modular, production-oriented RAG framework that organizes a pipeline into swappable components (data loaders, parsers, embedders, vector stores, retrievers, rerankers) with an API and UI, making every stage configurable and deployable rather than a monolithic notebook.",
    license: "Apache-2.0",
    tier: "framework",
    tags: ["modular", "production", "configurable", "api-and-ui"],
  },
  {
    title: "fastRAG",
    repo: "IntelLabs/fastRAG",
    url: "https://github.com/IntelLabs/fastRAG",
    description: "A research framework for efficient and optimized RAG pipelines that plugs into Haystack and Hugging Face, providing state-of-the-art retrievers, rerankers and generators plus hardware-optimized (Intel) backends for building and benchmarking fast, cost-aware retrieval-augmented systems.",
    license: "Apache-2.0",
    tier: "framework",
    tags: ["efficient", "optimized", "haystack", "research"],
  },
  {
    title: "Embedchain",
    repo: "mem0ai/embedchain",
    url: "https://github.com/mem0ai/embedchain",
    description: "An open-source RAG framework that makes building a 'chat with your data' app a few lines of code: add sources (files, URLs, YouTube, docs), and it handles loading, chunking, embedding and storing, then exposes a query/chat interface with pluggable LLMs and vector stores.",
    license: "Apache-2.0",
    tier: "framework",
    tags: ["chat-with-data", "data-sources", "pluggable", "simple-api"],
  },
  {
    title: "Korvus",
    repo: "postgresml/korvus",
    url: "https://github.com/postgresml/korvus",
    description: "A RAG pipeline that runs entirely inside PostgreSQL via PostgresML: embedding generation, vector search, reranking and even text generation are expressed in a single SQL query, collapsing the usual multi-service RAG stack into the database for low-latency, operationally simple retrieval.",
    license: "Apache-2.0",
    tier: "framework",
    tags: ["postgres", "in-database", "single-query", "postgresml"],
  },
  {
    title: "PaperQA2",
    repo: "Future-House/paper-qa",
    url: "https://github.com/Future-House/paper-qa",
    description: "A high-accuracy RAG system for scientific literature that retrieves from full-text papers and answers questions with per-sentence citations, using agentic retrieval and contextual summarization to ground responses in sources and reduce hallucination on technical corpora.",
    license: "Apache-2.0",
    tier: "framework",
    tags: ["scientific", "citations", "full-text", "agentic-retrieval"],
  },

  // --- Tier 3: graph-based RAG (build a knowledge graph, retrieve over it) ------
  {
    title: "Microsoft GraphRAG",
    repo: "microsoft/graphrag",
    url: "https://github.com/microsoft/graphrag",
    description: "A graph-based RAG system that uses an LLM to extract an entity/relationship knowledge graph and hierarchical community summaries from a corpus, then answers global, 'connect-the-dots' questions by retrieving over the graph structure rather than isolated chunks.",
    license: "MIT",
    tier: "graphrag",
    tags: ["knowledge-graph", "community-summaries", "global-questions", "microsoft"],
  },
  {
    title: "LightRAG",
    repo: "HKUDS/LightRAG",
    url: "https://github.com/HKUDS/LightRAG",
    description: "A simple and fast graph-based RAG framework that builds a dual-level (entity + relation) knowledge graph during indexing and combines graph traversal with vector retrieval at query time, giving GraphRAG-style multi-hop reasoning with incremental updates and lower cost.",
    license: "MIT",
    tier: "graphrag",
    tags: ["graph-rag", "dual-level", "incremental", "multi-hop"],
  },
  {
    title: "nano-graphrag",
    repo: "gusye1234/nano-graphrag",
    url: "https://github.com/gusye1234/nano-graphrag",
    description: "A small, readable, hackable re-implementation of GraphRAG (~1k lines) that keeps the core graph-extraction-and-community-summarization pipeline while being easy to understand, extend and swap components on, serving as a reference RAG engine for experimentation.",
    license: "MIT",
    tier: "graphrag",
    tags: ["graph-rag", "minimal", "hackable", "reference"],
  },
  {
    title: "fast-graphrag",
    repo: "circlemind-ai/fast-graphrag",
    url: "https://github.com/circlemind-ai/fast-graphrag",
    description: "A streamlined, interpretable graph-based RAG framework that uses a PageRank-style retrieval over an LLM-extracted knowledge graph to find the most relevant context fast, aiming for GraphRAG-quality answers at a fraction of the indexing and query cost.",
    license: "MIT",
    tier: "graphrag",
    tags: ["graph-rag", "pagerank", "interpretable", "low-cost"],
  },

  // --- Tier 4: RAG optimization / research toolkits (tune and benchmark RAG) ----
  {
    title: "AutoRAG",
    repo: "Marker-Inc-Korea/AutoRAG",
    url: "https://github.com/Marker-Inc-Korea/AutoRAG",
    description: "An AutoML tool for RAG that automatically searches over pipeline options (parsers, chunkers, embedders, retrievers, rerankers, prompts) against your own evaluation data to find and deploy the best-performing RAG configuration for a given corpus, instead of hand-tuning by trial and error.",
    license: "Apache-2.0",
    tier: "research",
    tags: ["automl", "pipeline-search", "evaluation", "optimization"],
  },
  {
    title: "FlashRAG",
    repo: "RUC-NLPIR/FlashRAG",
    url: "https://github.com/RUC-NLPIR/FlashRAG",
    description: "A Python toolkit for reproducible RAG research that provides a modular library of retrievers, rerankers, generators and pre-implemented state-of-the-art RAG methods together with standardized benchmark datasets, so RAG algorithms can be compared on a level playing field.",
    license: "MIT",
    tier: "research",
    tags: ["research", "reproducible", "benchmarks", "sota-methods"],
  },
];

// Human-readable description of each tier for the stub body.
const TIER_BLURB = {
  app: "an end-to-end RAG application — point it at a corpus or connect data sources and it serves a ready chat/search surface with grounded, cited answers out of the box",
  framework: "a RAG framework/library — you compose the ingest -> retrieve -> generate pipeline in code (or via an API), with pluggable parsers, embedders, stores, retrievers and generators",
  graphrag: "a graph-based RAG engine — it uses an LLM to build an entity/relationship knowledge graph from the corpus and retrieves over that structure, enabling multi-hop and whole-dataset reasoning that flat chunk retrieval misses",
  research: "a RAG optimization/research toolkit — it searches over or benchmarks pipeline configurations against evaluation data so you can tune (or reproducibly compare) RAG systems instead of guessing",
};

// --- Adapter ------------------------------------------------------------------

function ragAdapter() {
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
      const tierBlurb = TIER_BLURB[item.tier] || "an end-to-end retrieval-augmented-generation engine";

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
          tags: ["rag", "retrieval-augmented-generation", "retrieval", "infrastructure", ...(item.tags || [])],
        },
        body:
          `## What it is\n${desc}\n\n` +
          `## When to use it\nReach for ${item.title} when your agent needs grounded answers over a document corpus rather than raw model knowledge: it is ${tierBlurb}. It sits at the orchestration stage of retrieval: corpus -> parse/chunk -> embed -> vector/graph store -> retrieve+rerank -> LLM answer with citations — a RAG engine owns that whole pipeline. It composes the primitives Armory lists separately: the vector/retrieval stores (vectordb), embedding models (embeddings), rerankers (rerankers) and document parsers/chunkers (docparse). Distinct from the general agent frameworks (LangChain/LlamaIndex/Haystack) in Armory's frameworks list, which are broad LLM-app toolkits rather than retrieval-first systems.\n\n` +
          `## How to install / invoke\nSee the source repo or docs at ${sourceUrl}.\n\n` +
          `## Notes\nListed from Armory's RAG-engine list — the end-to-end retrieval-augmented-generation systems that compose chunking + embeddings + a vector/graph store + a reranker + an LLM into a working ingest -> retrieve -> generate pipeline. GraphRAG appears elsewhere only as a single memory detail page (type-scoped); the rest have no RAG-engine footprint in infrastructure. Verified ${VERIFIED_AT}.`,
      };
    },
  };
}

// --- runCollection (mirrors crawl-guigrounding.mjs) --------------------------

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
    const adapter = ragAdapter();
    const written = await runCollection(adapter, { dryRun });
    if (written.length === 0) {
      console.error("[rag] No stubs produced — check records array.");
      process.exit(1);
    }
    // Spot-check: print sample slugs from beginning, middle, end.
    const samples = [written[0], written[Math.floor(written.length / 2)], written[written.length - 1]];
    for (const s of samples) console.log(`[rag] sample: ${s.frontmatter.name}`);
  } catch (err) {
    console.error(`[rag] FATAL: ${err.message}`);
    process.exit(1);
  }
}

if (import.meta.url === `file://${process.argv[1]}`) main(process.argv);
