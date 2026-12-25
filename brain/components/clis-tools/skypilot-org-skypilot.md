---
name: skypilot-org-skypilot
type: clis-tools
description: >
  The AI Compute Platform for frontier teams. SkyPilot turns fragmented AI compute into one AI supercomputer, so frontier AI teams build custom intelligence faster.
source_repo: skypilot-org/skypilot
source_url: https://github.com/skypilot-org/skypilot
license: Apache-2.0
cli_compat: [claude, codex, cursor, gemini, opencode]
maturity: experimental
stars: 11010
eval_score: null
mentions: 2
verified_at: 2026-12-25
related: []
tags: [sentinel-feed, clis-tools]
forks: 1435
pushed_at: "2026-12-25T07:31:50Z"
---
## What it is
Runs AI jobs on many clouds and on Kubernetes, and ships its own agent skill.

## When to use it
When an agent must run a training or batch job on whichever cloud has a GPU.

## How to install / invoke
```bash
claude plugin marketplace add skypilot-org/skypilot
claude plugin install skypilot@skypilot
```
Other agents: see `agent/INSTALL.md`. It starts paid machines: set a spend limit first.

## Notes
Contributed by Sentinel through the contributor feed (practitioner mentions), 2026-12-25.
