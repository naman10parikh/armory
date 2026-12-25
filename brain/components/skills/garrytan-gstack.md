---
name: garrytan-gstack
type: skills
description: >
  Use Garry Tan's exact Claude Code setup: 23 opinionated tools that serve as CEO, Designer, Eng Manager, Release Manager, Doc Engineer, and QA
source_repo: garrytan/gstack
source_url: https://github.com/garrytan/gstack
license: unknown
cli_compat: [claude, codex, cursor, gemini, opencode]
maturity: experimental
stars: 145794
eval_score: null
mentions: 12
verified_at: 2026-09-02
related: []
tags: [sentinel-feed]
forks: 21525
pushed_at: "2026-12-25T19:43:54Z"
---
## What it is
Use Garry Tan's exact Claude Code setup: 23 opinionated tools that serve as CEO, Designer, Eng Manager, Release Manager, Doc Engineer, and QA

## When to use it
Only for a trial, for now. The maker's own tests are mixed, and none covers the current release ([results](https://github.com/garrytan/gstack-evals), read 2026-12-25):
- `/review` caught known bugs in 22 of 84 tries, against 3 of 84 for plain Claude, at 8.9 times the cost. Nearly all those bugs came from gstack's own family of reviews.
- A later `/review` test ran on another maker's model. It caught fewer known blockers than that model without gstack ([README](https://github.com/garrytan/gstack)).
- The shipping workflow, also on that other model, only tied it without gstack on 12 of 12 easy tasks. It cost 7 to 11 times as much.

## How to install / invoke
See the source README: https://github.com/garrytan/gstack

Setup changes every project on the machine. It links skills into `~/.claude/skills` and adds two hooks to `~/.claude/settings.json` without asking. Back up that settings file first.

## Notes
Surfaced by the Sentinel→Armory feed (practitioner mentions), 2026-09-02. Pending verify → promote.
