---
name: uditgoenka-autoresearch
type: clis-tools
description: >
  Claude Autoresearch Skill — Autonomous goal-directed iteration for Claude Code. Inspired by Karpathy's autoresearch. Modify → Verify → Keep/Discard → Repeat (25 rounds by default).
source_repo: uditgoenka/autoresearch
source_url: https://github.com/uditgoenka/autoresearch
license: MIT
cli_compat: [claude, codex, opencode]
maturity: experimental
stars: 6994
eval_score: null
mentions: 2
verified_at: 2026-12-25
related: []
tags: [sentinel-feed, clis-tools]
forks: 500
pushed_at: "2026-12-01T09:22:44Z"
---
## What it is
A general version of Karpathy's autoresearch loop: change, score, keep only what scores better.

## When to use it
When one command prints the score, such as test coverage.

## How to install / invoke
`npx skills add uditgoenka/autoresearch`, then `/autoresearch` with a goal, scope, metric and verify command. Set a guard, such as `Guard: npm test`, so a better score cannot hide a broken feature.

## Notes
Contributed by Sentinel through the contributor feed (practitioner mentions), 2026-12-25.
