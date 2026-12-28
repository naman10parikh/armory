---
name: agent-coherence-stale-write-guard-fs
type: mcps
description: >
  Coherence guard for shared files: when two agents write the same file, the stale writer is denied instead of silently overwriting, then reacquires and retries. Single-host, TLA+-verified.
source_repo: Cohexa-ai/agent-coherence
source_url: https://github.com/Cohexa-ai/agent-coherence
license: Apache 2.0
cli_compat: [claude, cursor, codex, opencode, gemini]
maturity: experimental
stars: 16
eval_score: null
verified_at: 2026-05-27
related: []
tags: [glama, mcp]
forks: 10
pushed_at: "2026-12-28T01:45:11Z"
---
## What it is
Coherence guard for shared files: when two agents write the same file, the stale writer is denied instead of silently overwriting, then reacquires and retries. Single-host, TLA+-verified.

## When to use it
Coherence guard for shared files: when two agents write the same file, the stale writer is denied instead of silently overwriting, then reacquires and retries. Single-host, TLA+-verified.

## How to install / invoke
See [Glama](https://glama.ai/mcp/servers/pdoowcj8d9) for the install config.

## Notes
Discovered via the Glama MCP registry (live API). Pending verify -> promote.
