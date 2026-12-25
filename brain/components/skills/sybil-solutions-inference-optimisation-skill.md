---
name: sybil-solutions-inference-optimisation-skill
type: skills
description: >
  Agent skill for hill-climbing local LLM serving speed (decode, speculative decoding, prefill, KV, startup, TTFT) on any hardware and quantization
source_repo: sybil-solutions/inference-optimisation-skill
source_url: https://github.com/sybil-solutions/inference-optimisation-skill
license: MIT
cli_compat: [claude, codex, cursor, gemini, opencode]
maturity: experimental
stars: 3859
eval_score: null
mentions: 1
verified_at: 2026-12-25
related: []
tags: [sentinel-feed, skills]
forks: 355
pushed_at: "2026-12-04T23:01:33Z"
---
## What it is
Tunes a local model server. It works out the hardware limit, then tests one change at a time against control runs.

## When to use it
When you serve a model yourself. It does not help with hosted models.

## How to install / invoke
Clone the repository and copy `skills/inference-optimisation` into `~/.claude/skills/`. Read its scripts before you run them. Speed figures are the author's own. We found no one who reproduced them.

## Notes
Contributed by Sentinel through the contributor feed (practitioner mentions), 2026-12-25.
