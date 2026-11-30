#!/usr/bin/env node
// Component model-quantization / compression crawler. Curated list of the LLM
// WEIGHT-QUANTIZATION and MODEL-COMPRESSION libraries that shrink a trained model
// so it fits in less memory and serves faster: post-training quantization (PTQ)
// toolkits that drop FP16 weights to 4/3/2-bit (AWQ, GPTQ, HQQ, AQLM, QuIP#, etc.),
// runtime / training-aware quantizers used during fine-tuning and serving
// (bitsandbytes for QLoRA, torchao, Optimum Quanto), and broad compression pipelines
// that combine quantization with pruning/sparsity/distillation (LLM Compressor,
// Intel Neural Compressor). This is the COMPRESS stage — the bridge between the
// train side (training frameworks, A16) and the serve side (inference engines, A24):
// you train or download FP16 weights, quantize/compress them HERE, then hand the
// smaller checkpoint to an inference engine (vLLM/SGLang/llama.cpp/TGI) or gateway.
// Nothing across the 12 categories captured this layer as a first-class component:
// the infrastructure list has the TRAIN side and the SERVE side but nothing that
// quantizes the weights between them. These libraries appear in the catalog only as
// `skills` (hqq-quantization, quantizing-models-bitsandbytes) — type-scoped, so there
// is no clash in `infrastructure`. Zero network calls — records are embedded for
// determinism.
//
// Run:
//   node ingest/crawl-quant.mjs           # dry-run
//   node ingest/crawl-quant.mjs --apply   # write to incoming/quant/
import { mkdirSync, writeFileSync, existsSync, rmSync } from "node:fs";
import { join, dirname } from "node:path";
import { fileURLToPath } from "node:url";
import { toMarkdown, slugify } from "./crawl.mjs";
import { parseFrontmatter } from "./catalog.mjs";

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..");
const INCOMING = join(ROOT, "incoming");
const VERIFIED_AT = "2026-05-29";
const SOURCE_NAME = "quant";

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
// tags }. All entries are real, well-known open-source LLM quantization /
// compression libraries with real GitHub repos. Titles slugify disjoint from the
// existing infrastructure list and from each other; the same names appear elsewhere
// only as `skills`, which are type-scoped, so there is no clash in `infrastructure`.
// Licenses are stated only where confidently known; research repos with uncertain
// licensing keep `license: unknown` rather than a guess.

const records = [
  // --- Tier 1: post-training weight-only quantization toolkits (PTQ) ----------
  {
    title: "AutoAWQ",
    repo: "casper-hansen/AutoAWQ",
    url: "https://github.com/casper-hansen/AutoAWQ",
    description: "An easy-to-use package for 4-bit Activation-aware Weight Quantization (AWQ) of large language models, producing quantized checkpoints that load directly into vLLM, TGI, and Transformers for ~2-3x smaller, faster inference.",
    license: "MIT",
    tier: "ptq",
    tags: ["awq", "4-bit", "weight-only", "activation-aware"],
  },
  {
    title: "GPTQModel",
    repo: "ModelCloud/GPTQModel",
    url: "https://github.com/ModelCloud/GPTQModel",
    description: "A production GPTQ quantization toolkit (successor to AutoGPTQ) that quantizes LLM weights to 4/3/2-bit using the GPTQ algorithm, with broad model coverage, fast kernels, and export compatible with vLLM, SGLang, and Transformers.",
    license: "Apache-2.0",
    tier: "ptq",
    tags: ["gptq", "4-bit", "weight-only", "kernels"],
  },
  {
    title: "HQQ",
    repo: "mobiusml/hqq",
    url: "https://github.com/mobiusml/hqq",
    description: "Half-Quadratic Quantization: a fast, calibration-free quantizer that compresses model weights to 8/4/3/2/1-bit in seconds without needing a calibration dataset, with optimized backends for low-bit inference.",
    license: "Apache-2.0",
    tier: "ptq",
    tags: ["calibration-free", "low-bit", "weight-only", "fast"],
  },
  {
    title: "AQLM",
    repo: "Vahe1994/AQLM",
    url: "https://github.com/Vahe1994/AQLM",
    description: "Additive Quantization of Language Models: an extreme PTQ method that compresses LLMs to roughly 2-3 bits per weight using additive codebooks while preserving accuracy, enabling large models to run on consumer hardware.",
    license: "Apache-2.0",
    tier: "ptq",
    tags: ["additive-quantization", "2-bit", "extreme-compression", "codebooks"],
  },
  {
    title: "QuIP Sharp",
    repo: "Cornell-RelaxML/quip-sharp",
    url: "https://github.com/Cornell-RelaxML/quip-sharp",
    description: "QuIP#: a 2-bit post-training quantization method using incoherence processing and lattice codebooks to push LLM weights to extremely low bit-widths while retaining usable quality, with fast inference kernels.",
    license: "unknown",
    tier: "ptq",
    tags: ["2-bit", "incoherence-processing", "lattice-codebook", "extreme-compression"],
  },
  {
    title: "AutoRound",
    repo: "intel/auto-round",
    url: "https://github.com/intel/auto-round",
    description: "Intel's SignRound-based post-training quantization that optimizes weight rounding with lightweight sign-gradient descent to produce accurate 2/3/4-bit LLM checkpoints exportable to GPTQ, AWQ, and other inference formats.",
    license: "Apache-2.0",
    tier: "ptq",
    tags: ["signround", "weight-rounding", "4-bit", "export"],
  },
  {
    title: "EETQ",
    repo: "NetEase-FuXi/EETQ",
    url: "https://github.com/NetEase-FuXi/EETQ",
    description: "Easy & Efficient Quantization for Transformers: a per-channel weight-only 8-bit (W8A16) quantization library with high-performance GEMM kernels that quantizes a model on the fly with a single line of code, no calibration required.",
    license: "Apache-2.0",
    tier: "ptq",
    tags: ["int8", "weight-only", "per-channel", "gemm-kernels"],
  },
  {
    title: "SmoothQuant",
    repo: "mit-han-lab/smoothquant",
    url: "https://github.com/mit-han-lab/smoothquant",
    description: "A training-free W8A8 quantization technique that migrates quantization difficulty from activations to weights via a per-channel smoothing transform, enabling accurate 8-bit weight-and-activation inference for LLMs.",
    license: "MIT",
    tier: "ptq",
    tags: ["w8a8", "int8", "activation-smoothing", "training-free"],
  },

  // --- Tier 2: runtime / training-aware quantizers (fine-tune + serve) --------
  {
    title: "bitsandbytes",
    repo: "bitsandbytes-foundation/bitsandbytes",
    url: "https://github.com/bitsandbytes-foundation/bitsandbytes",
    description: "A lightweight CUDA wrapper providing 8-bit optimizers and 4-bit/8-bit weight quantization, the standard backend for QLoRA fine-tuning and for loading large models in low precision directly through Transformers.",
    license: "MIT",
    tier: "runtime",
    tags: ["qlora", "4-bit", "8-bit", "optimizers"],
  },
  {
    title: "Optimum Quanto",
    repo: "huggingface/optimum-quanto",
    url: "https://github.com/huggingface/optimum-quanto",
    description: "Hugging Face's PyTorch quantization backend that quantizes weights and activations to int8/int4/int2/float8 with a unified API, working across Transformers and Diffusers models for both training and inference.",
    license: "Apache-2.0",
    tier: "runtime",
    tags: ["pytorch", "int8", "fp8", "unified-api"],
  },
  {
    title: "torchao",
    repo: "pytorch/ao",
    url: "https://github.com/pytorch/ao",
    description: "PyTorch's native architecture-optimization library for quantization and sparsity: int8/int4/float8 weight and activation quantization plus sparsity, composable with torch.compile and FSDP for training and inference.",
    license: "BSD-3-Clause",
    tier: "runtime",
    tags: ["pytorch-native", "sparsity", "fp8", "torch-compile"],
  },

  // --- Tier 3: broad compression pipelines (quant + prune + distill) ----------
  {
    title: "LLM Compressor",
    repo: "vllm-project/llm-compressor",
    url: "https://github.com/vllm-project/llm-compressor",
    description: "The vLLM project's library for compressing LLMs with GPTQ, SmoothQuant, SparseGPT, int8/int4, and fp8 schemes, producing checkpoints that load and serve natively in vLLM for accelerated low-precision inference.",
    license: "Apache-2.0",
    tier: "toolkit",
    tags: ["gptq", "sparsegpt", "fp8", "vllm"],
  },
  {
    title: "Intel Neural Compressor",
    repo: "intel/neural-compressor",
    url: "https://github.com/intel/neural-compressor",
    description: "An open-source model-compression toolkit that applies quantization, pruning, and knowledge distillation across PyTorch, TensorFlow, and ONNX Runtime, with accuracy-aware tuning to compress models while meeting an accuracy target.",
    license: "Apache-2.0",
    tier: "toolkit",
    tags: ["quantization", "pruning", "distillation", "accuracy-aware"],
  },
];

// Human-readable description of each tier for the stub body.
const TIER_BLURB = {
  ptq: "a post-training weight-quantization toolkit — it takes trained FP16 weights and compresses them to low bit-widths (4/3/2-bit) without retraining, producing a smaller checkpoint an inference engine can serve",
  runtime: "a runtime / training-aware quantizer — it quantizes weights (and often activations) in low precision for QLoRA-style fine-tuning and low-memory serving, integrated with PyTorch and Transformers",
  toolkit: "a broad model-compression pipeline — it combines quantization with pruning, sparsity, and distillation and tunes against an accuracy target before exporting a compressed model for serving",
};

// --- Adapter ------------------------------------------------------------------

function quantAdapter() {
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
      const tierBlurb = TIER_BLURB[item.tier] || "a model-quantization infrastructure component";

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
          tags: ["quantization", "model-compression", "low-bit", "inference-optimization", ...(item.tags || [])],
        },
        body:
          `## What it is\n${desc}\n\n` +
          `## When to use it\nReach for ${item.title} when you need to shrink a trained model so it fits in less memory and serves faster: it is ${tierBlurb}. It sits at the compress stage of the model lifecycle — train / fine-tune (A16) -> compress / quantize (this) -> serve (inference engine, A24) -> route (gateway, A13) -> orchestrate (framework, A14) -> agent.\n\n` +
          `## How to install / invoke\nSee the source repo or docs at ${sourceUrl}.\n\n` +
          `## Notes\nListed from Armory's model-quantization infrastructure list — the compression substrate that turns FP16 weights into low-bit checkpoints the serving layer runs. Distinct from the training frameworks (which produce the weights) and the inference engines (which run the forward pass): a quantizer compresses the weights between them. Appears elsewhere in the catalog only as a skill, not as the library itself. Verified ${VERIFIED_AT}.`,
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
    const adapter = quantAdapter();
    const written = await runCollection(adapter, { dryRun });
    if (written.length === 0) {
      console.error("[quant] No stubs produced — check records array.");
      process.exit(1);
    }
    // Spot-check: print sample slugs from beginning, middle, end.
    const samples = [written[0], written[Math.floor(written.length / 2)], written[written.length - 1]];
    for (const s of samples) console.log(`[quant] sample: ${s.frontmatter.name}`);
  } catch (err) {
    console.error(`[quant] FATAL: ${err.message}`);
    process.exit(1);
  }
}

if (import.meta.url === `file://${process.argv[1]}`) main(process.argv);
