---
name: agingbench
type: evals
description: >
  Use when an agent will run for weeks: test how its memory decays over many simulated sessions, and at which stage it fails.
source_repo: VITA-Group/AgingBench
source_url: https://github.com/VITA-Group/AgingBench
license: MIT
cli_compat: [claude, codex, cursor]
maturity: experimental
stars: 18
eval_score: null
verified_at: 2026-12-28
related: [xiaowu0162-longmemeval, hust-ai-hyz-memoryagentbench, supermemoryai-memorybench, ama-bench-ama-bench, persistent-ai-agents-course]
tags: [memory, benchmark, long-running-agents, reliability, evals]
forks: 0
pushed_at: "2026-06-05T01:18:25Z"
---
## What it is
A benchmark that feeds an agent's memory one simulated session after another and asks questions at checkpoints. The results show how much it forgets, and why. It names four causes:

- **Compression:** a fact is dropped when the memory is rewritten shorter.
- **Interference:** similar facts pile up and hide the right one.
- **Revision:** a value changed, and the agent answers with the old one.
- **Maintenance:** an event such as a model swap removes facts the agent had.

Project page and results: https://agingbench.github.io. Paper (NeurIPS 2026): https://arxiv.org/abs/2605.26302

## When to use it
When you choose a memory design for a long-running agent, or before you replace the model that maintains its memory.

## How to install / invoke
From the README, in a clone of the repository:

```bash
git clone https://github.com/VITA-Group/AgingBench.git && cd AgingBench && uv sync --extra api --project prototype

uv run --project prototype agingbench run \
  --scenario s6_naturalistic \
  --sut agingbench/registry/suts/qwen3_8b/qwen3_8b_lossy_compress.yaml \
  --generated --sessions 10 --card
```

To look at your own agent with no install, open the Lifespan Check: https://agingbench.github.io/telemetry.html. It reads Claude Code session files, or JSONL in a generic form, inside the browser. The page says that nothing is uploaded.

## Notes
- These commands come from the project's README. They were not run for this page.
- It needs Python 3.10 or newer, `uv`, and room for PyTorch. The run above uses Qwen3-8B on a local GPU and needs no key. API models need a provider key, and each call is billed.
- By the README's own estimate, the lite suite takes about 30 minutes and the full one about 6 hours. Scenario S8 also needs Docker.
- The project page still marks its code as "soon". The public repository holds version 0.3.0, last changed on 5 June 2026, so it may not reproduce the tables on that page.
- The Lifespan Check needs at least three sessions. It gives signals, not scores, because a real trace has no answer key.
- Best alternative: [[xiaowu0162-longmemeval]], a better-known test of long chat memory. It asks 500 questions about five memory abilities and does not measure decay over time.
