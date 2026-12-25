---
name: runpod-runpod-plugins-official
type: clis-tools
description: >
  Official Runpod plugin for AI coding agents. Skills plus the hosted Runpod MCP server for managing pods, serverless endpoints, templates and volumes. Works with Claude Code, Codex and Gemini CLI.
source_repo: runpod/runpod-plugins-official
source_url: https://github.com/runpod/runpod-plugins-official
license: Apache-2.0
cli_compat: [claude, codex, cursor, gemini, opencode]
maturity: experimental
stars: 66
eval_score: null
mentions: 1
verified_at: 2026-12-25
related: []
tags: [sentinel-feed, clis-tools]
forks: 11
pushed_at: "2026-12-23T20:32:41Z"
---
## What it is
Runpod's own plugin that lets a coding agent rent and manage cloud GPUs.

## When to use it
When one job needs a GPU and a person is there to watch the spend.

## How to install / invoke
```bash
claude plugin marketplace add runpod/runpod-plugins-official
claude plugin install runpod@runpod
```
Run `/reload-plugins`, then sign in to runpod from `/mcp` with OAuth. The setup page names no automatic shutdown or cost cap, so check that the pod is gone. Not tested.

## Notes
Contributed by Sentinel through the contributor feed (practitioner mentions), 2026-12-25.
