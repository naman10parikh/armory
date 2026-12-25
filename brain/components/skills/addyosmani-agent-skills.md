---
name: addyosmani-agent-skills
type: skills
description: >
  Use when a coding agent skips steps or calls work done without proof.
source_repo: addyosmani/agent-skills
source_url: https://github.com/addyosmani/agent-skills
license: MIT
cli_compat: [claude, codex, cursor, gemini, opencode]
maturity: experimental
stars: 126663
eval_score: null
mentions: 3
verified_at: 2026-12-25
related: []
tags: [sentinel-feed, skills]
forks: 13176
pushed_at: "2026-12-23T22:32:00Z"
---
## What it is
26 skills from spec to ship. Each lists excuses for skipping steps and ends with required evidence.

## When to use it
An agent says work is done without showing proof.

## How to install / invoke
- Any agent, all 26 skills: `npx skills add addyosmani/agent-skills`
- One skill only: add `--skill code-review-and-quality`, or another name from the [README](https://github.com/addyosmani/agent-skills#readme).

## Notes
Contributed by Sentinel through the contributor feed (practitioner mentions), 2026-12-25. Install command not yet run.
