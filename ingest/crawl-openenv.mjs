#!/usr/bin/env node
// Component OPENENV crawler. Reads envs/ in openenv/OpenEnv (formerly meta-pytorch/OpenEnv) and emits one
// `infrastructure` stub per agent environment, plus one for the framework, into incoming/openenv/. An OpenEnv
// environment is a Docker image an agent works inside (a browser, a shell, a notebook, a calendar, ...), driven
// through reset/step/state over a WebSocket.
//
// KEPT is a hand-read list, because upstream mixes work environments with games and demos and does not label them,
// and many READMEs never say in one sentence what the environment is. Its texts come from each README. The folder,
// its Dockerfile, its port and the licence are read from the clone on every run: a folder that is gone is dropped,
// and one that nobody has read yet is named in the log.
// `stars` stays null on an environment: the repository's count is not any single environment's.
//
// Run:
//   node ingest/crawl-openenv.mjs           # dry-run
//   node ingest/crawl-openenv.mjs --apply   # write to incoming/openenv/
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
const SOURCE_NAME = "openenv";
const REPO = "openenv/OpenEnv";
const REPO_URL = `https://github.com/${REPO}`;

// folder -> what it is, when to use it, what it needs (`env`: variables the container must get), tags.
const KEPT = {
  agent_world_model_env: {
    title: "Agent World Model",
    what: "1,000 synthetic tool-use environments with 10,000 tasks behind one server. Each is an MCP server with its own tools, database state and verification logic.",
    when: "When you want to train or test an agent's tool calling across many different tool sets, not just one.",
    tags: ["mcp", "tool-use", "synthetic"],
  },
  browsergym_env: {
    title: "BrowserGym",
    what: "Browser tasks for web agents through BrowserGym: MiniWoB++ runs on its own, and WebArena, VisualWebArena and WorkArena are available too.",
    when: "When you want to train a web agent on simple pages first, then score it on realistic sites.",
    needs: "MiniWoB++ needs nothing else; WebArena needs its own backend sites running, with their URLs passed in.",
    tags: ["browser", "web-agent", "browsergym"],
  },
  calendar_env: {
    title: "Calendar",
    what: "A simulated Google Calendar with several users, exposed as 37 MCP tools. Each episode runs on a SQLite database you seed with SQL, and SQL queries check whether the task was done.",
    when: "When you want to test a scheduling or assistant agent without touching a real calendar.",
    tags: ["mcp", "calendar", "simulation"],
  },
  coding_env: {
    title: "Coding",
    what: "Runs an agent's Python code and returns stdout, stderr and the exit code. Each session has its own worker process, and a reset starts a new one.",
    when: "When an agent only needs to run Python snippets and read the result.",
    tags: ["code-execution", "python"],
  },
  coding_tools_env: {
    title: "Coding Tools",
    what: "A coding environment with separate file and shell tools, modeled after SETA. Each episode gets a fresh E2B sandbox, and verify commands you supply set the reward.",
    when: "When you want to train or test a coding agent that has several tools, with your own setup and verify commands.",
    needs: "Each episode creates an E2B sandbox. The agent is root there and can influence the verify commands, so do not treat the reward as tamper-proof.",
    env: ["E2B_API_KEY"],
    tags: ["coding-agent", "sandbox", "e2b"],
  },
  data_analysis_env: {
    title: "Data Analysis",
    what: "Questions about real CSV, TSV and JSON files, answered from a live Python session with pandas. A deterministic grader scores the answer, with no LLM judge.",
    when: "When you want to train or score a data-analysis agent on tasks with a checkable answer.",
    tags: ["data-analysis", "pandas", "python"],
  },
  finqa_env: {
    title: "FinQA",
    what: "290 financial questions on SEC 10-K filings, answered with tools that list tables, read their metadata and run SQL. Based on Snorkel AI's FinQA benchmark.",
    when: "When you want to score an agent that has to find and compute figures in financial tables.",
    needs: "Upstream marks the dataset as evaluation only: do not train on it.",
    tags: ["finance", "sql", "tool-use"],
  },
  git_env: {
    title: "Git",
    what: "Git repositories on a Gitea server for an agent to list, clone and run git commands in, with fast resets to a chosen repository state.",
    when: "When you want to train or test an agent on git work from a known starting commit.",
    needs: "Needs a Gitea server beside it: the README's setup script starts one and shows how to load a repository.",
    tags: ["git", "gitea", "coding-agent"],
  },
  harbor_env: {
    title: "Harbor",
    what: "Runs Harbor tasks through real coding agents (Claude Code, Codex, OpenCode, Gemini CLI and others) and returns the task's reward with the full trace of every model call.",
    when: "When you want to evaluate or train one model across several coding agents without an integration for each.",
    needs: "Needs Python 3.12 or newer, a model endpoint and one of Harbor's sandboxes. Exact token ids and logprobs come only from vLLM or SGLang endpoints.",
    run: "pip install \"openenv[harbor]\"\nopenenv harbor serve --llm-url <model endpoint> --api-key <key> --model <model>",
    tags: ["harbor", "coding-agent", "trajectories"],
  },
  julia_env: {
    title: "Julia",
    what: "Runs an agent's Julia code and its tests, and returns the output, the number of tests passed and failed, and a reward.",
    when: "When you want to train or test an agent on Julia programming.",
    tags: ["code-execution", "julia"],
  },
  jupyter_env: {
    title: "Jupyter",
    what: "A stateful Jupyter-style Python notebook as MCP tools: add a cell, edit the last one, run a shell command. Variables, files and plots last until the next reset.",
    when: "When an agent should work the way a person does in a notebook, one cell at a time.",
    needs: "Each episode creates an E2B Code Interpreter sandbox.",
    env: ["E2B_API_KEY"],
    tags: ["mcp", "jupyter", "code-execution", "e2b"],
  },
  kernrl: {
    title: "kernrl",
    what: "GPU kernel optimization: the agent gets a PyTorch reference and must write a CUDA or Triton kernel that gives the same output faster. Each submission is compiled, checked and timed.",
    when: "When you want to train or test a model on writing fast GPU kernels.",
    needs: "Needs an NVIDIA GPU with the CUDA toolkit.",
    gpu: true,
    tags: ["gpu", "cuda", "triton", "code-execution"],
  },
  openapp_env: {
    title: "OpenApp",
    what: "Simulated web apps (calendar, to-do list, messenger, maps) that an agent uses through browser actions such as click, fill and scroll. Wraps OpenApps and BrowserGym.",
    when: "When you want to train or test a UI agent on everyday apps without real accounts.",
    needs: "The image is about 5.7 GB, because it includes Chromium and the apps.",
    tags: ["browser", "ui-agent", "simulation"],
  },
  ortools_env: {
    title: "OR-Tools",
    what: "Hard operations-research problems (job shop, vehicle routing, rostering, timetabling and more) that an agent solves in a Python sandbox, scored against an OR-Tools reference solution.",
    when: "When you want to train or test an agent on designing optimization algorithms.",
    needs: "Upstream says the sandbox is not ready for hostile submissions: do not publish it as a public service.",
    tags: ["optimization", "or-tools", "python"],
  },
  repl_env: {
    title: "REPL",
    what: "Runs model-written Python in a namespace that persists between steps, and lets that code call a model again, following the Recursive Language Model (RLM) paper.",
    when: "When a model should work through a long context in code and hand parts of it to further model calls.",
    needs: "Model calls from the code need a Hugging Face token (HF_TOKEN). The interpreter is not a sandbox, as the README says, so keep it in the container.",
    tags: ["repl", "python", "recursive-language-model"],
  },
  sql_optim_env: {
    title: "SQL Query Optimization",
    what: "The agent gets a slow SQL query and its schema and returns a faster one. Both run on a real DuckDB database, and the score combines measured speedup, correct results and the written review.",
    when: "When you want to train or test an agent on tuning SQL against real timings.",
    tags: ["sql", "duckdb", "optimization"],
  },
  terminus_env: {
    title: "Terminus",
    what: "A coding environment with a single tool, a terminal. Each episode gets a fresh E2B sandbox, and verify commands you supply set the reward when the agent submits its answer.",
    when: "When you want to train or test a terminal agent with the smallest possible tool surface.",
    needs: "Each episode creates an E2B sandbox. Processes the agent leaves running can affect verification, so do not treat the reward as tamper-proof.",
    env: ["E2B_API_KEY"],
    tags: ["terminal", "coding-agent", "sandbox", "e2b"],
  },
  websearch_env: {
    title: "Web Search",
    what: "Live Google search for an agent through Serper.dev, or through Keenable, returned as formatted text and a list of pages.",
    when: "When an agent trained or tested in OpenEnv needs live web results.",
    needs: "It computes no reward, so add your own.",
    env: ["SERPER_API_KEY"],
    tags: ["web-search", "serper"],
  },
};

// Read and left out, so the log names only folders that are new upstream.
const EXCLUDED = new Set([
  // games, puzzles and control simulators
  "atari_env", "carla_env", "chess_env", "connect4_env", "dm_control_env", "finrl_env", "grid_world_env",
  "harvest_rush_env", "maze_env", "openspiel_env", "snake_env", "spatial_gym_env", "sumo_rl_env", "textarena_env",
  "unity_env", "wildfire_env",
  // question sets and single-decision tasks: nothing for an agent to work in
  "chat_env", "dipg_safety_env", "fraud_triage_env", "llm_capacity_env", "pelican_svg_env", "qed_math_env",
  "reasoning_gym_env", "sophistry_bench_sprint_env", "thinkingbox_env",
  // a smoke test, a code example, a prototype
  "echo_env", "helium_browser_env", "posttrain_env",
  // wrappers of benchmarks the catalog already lists
  "tau2_env", "tbench2_env",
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

// --- Reader ------------------------------------------------------------------

function readEnv(dir, id) {
  const dockerfile = ["server/Dockerfile", "Dockerfile"].find((f) => existsSync(join(dir, id, f)));
  const port = /^port:\s*(\d+)/m.exec(readFileSync(join(dir, id, "openenv.yaml"), "utf8"))?.[1] || "8000";
  return {
    id,
    dockerfile,
    port,
    // `openenv build` uses the environment's folder as the build context; a Dockerfile that copies envs/... needs the
    // repository root instead.
    fromRoot: Boolean(dockerfile) && /^\s*COPY\s+(--\S+\s+)*envs\//m.test(readFileSync(join(dir, id, dockerfile), "utf8")),
  };
}

// --- Adapter -----------------------------------------------------------------

function openEnvAdapter() {
  let license = "unknown";
  const common = () => ({
    license,
    cli_compat: [], // driven by a training or eval loop, not installed into a coding agent
    stars: null,
    eval_score: null,
    verified_at: VERIFIED_AT,
  });

  return {
    name: SOURCE_NAME,

    async fetch() {
      const tmp = mkdtempSync(join(tmpdir(), "openenv-"));
      try {
        // A sparse clone: the root files (LICENSE) and envs/.
        execFileSync("git", ["clone", "--quiet", "--depth", "1", "--filter=blob:none", "--sparse", REPO_URL, tmp], { stdio: "pipe" });
        execFileSync("git", ["-C", tmp, "sparse-checkout", "set", "envs"], { stdio: "pipe" });
        if (/^BSD 3-Clause License/.test(readFileSync(join(tmp, "LICENSE"), "utf8"))) license = "BSD-3-Clause";
        const dir = join(tmp, "envs");
        const all = readdirSync(dir).sort().filter((id) => existsSync(join(dir, id, "openenv.yaml")));
        const kept = all.filter((id) => id in KEPT).map((id) => readEnv(dir, id)).filter((e) => e.dockerfile);
        const names = kept.map((e) => e.id);
        const gone = Object.keys(KEPT).filter((id) => !names.includes(id));
        const unread = all.filter((id) => !(id in KEPT) && !EXCLUDED.has(id));
        console.log(`[${SOURCE_NAME}] ${all.length} environments, ${kept.length} kept, license ${license}`);
        if (gone.length) console.warn(`[${SOURCE_NAME}] no longer upstream: ${gone.join(", ")}`);
        if (unread.length) console.warn(`[${SOURCE_NAME}] new upstream, not read yet: ${unread.join(", ")}`);
        // No environment left means the layout changed: emit nothing, not the framework alone.
        return kept.length ? [{ framework: true, count: all.length }, ...kept] : [];
      } finally {
        rmSync(tmp, { recursive: true, force: true });
      }
    },

    toComponent(rec) {
      if (rec.framework) {
        const what = "A framework for building, running and sharing isolated environments for agents. Each environment is a Docker image with one API (reset, step, state), used to train agents with reinforcement learning or to evaluate them.";
        return {
          frontmatter: {
            name: "openenv-openenv", type: "infrastructure", description: what, source_repo: REPO, source_url: REPO_URL,
            ...common(), maturity: "beta", related: ["openenv-harbor", "openenv-browsergym", "openenv-coding"],
            tags: ["openenv", "rl-environment", "sandbox", "agent-training"],
          },
          body:
            `## What it is\n${what} Its repository holds ${rec.count} environments, from browsers and coding sandboxes to games.\n\n` +
            `## When to use it\nWhen you want to train or evaluate an agent in a contained environment, and keep the same client code when you change the environment or the training framework (TRL, Unsloth, SkyRL and others).\n\n` +
            `## How to install / invoke\n\`\`\`bash\npip install openenv\nopenenv init my_env    # scaffold an environment\nopenenv build my_env   # build its Docker image\n\`\`\`\n\n` +
            `## Notes\nFormerly \`meta-pytorch/OpenEnv\`. Environments run locally in Docker, in a cloud sandbox, or as a Hugging Face Space. See the [documentation](https://openenv.github.io/OpenEnv/).`,
        };
      }
      const k = KEPT[rec.id];
      const url = `${REPO_URL}/tree/main/envs/${rec.id}`;
      const what = scrub(k.what);
      const short = rec.id.replace(/_env$/, "");
      const image = `openenv-${short}`; // the tag `openenv build` gives it
      const build = rec.fromRoot
        ? `docker build -t ${image} -f envs/${rec.id}/${rec.dockerfile} .`
        : `pip install openenv\nopenenv build envs/${rec.id}`;
      const flags = [k.gpu ? "--gpus all" : "", ...(k.env || []).map((v) => `-e ${v}`)].filter(Boolean).map((f) => `${f} `).join("");
      const run = k.run || `git clone ${REPO_URL}\ncd OpenEnv\n${build}\ndocker run --rm -p 127.0.0.1:${rec.port}:${rec.port} ${flags}${image}`;
      return {
        frontmatter: {
          name: slugify(`openenv-${short}`),
          type: "infrastructure",
          description: `${k.title} environment for OpenEnv. ${what}`,
          source_repo: REPO,
          source_url: url,
          ...common(),
          maturity: "experimental",
          related: ["openenv-openenv"],
          tags: ["openenv", "rl-environment", ...k.tags],
        },
        body:
          `## What it is\n${what}\n\n` +
          `## When to use it\n${scrub(k.when)}\n\n` +
          `## How to install / invoke\n\`\`\`bash\n${run}\n\`\`\`\n\nThen connect with the Python client shown in [its README](${url}).\n\n` +
          `## Notes\n${k.needs ? `${scrub(k.needs)} ` : ""}${license} covers the OpenEnv repository; software and data it wraps keep their own licence.`,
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
    const written = await runCollection(openEnvAdapter(), { dryRun });
    if (written.length === 0) throw new Error("no stubs produced; check the source layout");
    console.log(`[${SOURCE_NAME}] sample: ${written[0].frontmatter.name}`);
  } catch (err) {
    console.error(`[${SOURCE_NAME}] FATAL: ${err.message}`);
    process.exit(1);
  }
}

if (import.meta.url === `file://${process.argv[1]}`) main(process.argv);
