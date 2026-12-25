---
name: plannotator
type: hooks
description: >
  Local review screen for coding agents. A hook opens each plan for you to
  annotate, then approve or deny. It also reviews diffs and pull requests, and
  its Inbox collects agent questions.
source_repo: backnotprop/plannotator
source_url: https://github.com/backnotprop/plannotator
license: Apache-2.0
cli_compat: [claude, codex, opencode, gemini]
maturity: beta
verified_at: 2026-12-25
related: []
tags: [hook]
stars: 17777
forks: 1336
pushed_at: "2026-12-25T07:33:14Z"
mentions: 2
---
## What it is
A community hook, catalogued in awesome-claude-code. It opens an agent's plan in your browser. You comment, delete or replace text, then approve or deny. It also reviews files, local diffs, and GitHub or GitLab pull requests. Its Inbox collects questions from many agents.

## When to use it
Use it to approve plans before work starts, or when several agents wait on one person. In remote mode it listens on every network interface with no login, so keep the port closed to untrusted networks. Anyone with the full link can read a shared plan; `PLANNOTATOR_SHARE=disabled` turns sharing off. On Claude Code 2.1.287 or newer, Claude ends its turn and your decision arrives later as a message. `PLANNOTATOR_CLAUDE_MOD=0` restores the older flow ([README](https://github.com/backnotprop/plannotator#readme)).

## Source
From [`backnotprop/plannotator`](https://github.com/backnotprop/plannotator) — see the linked resource for full implementation and usage.
