---
name: asymptote-labs-agent-beacon
type: observability
description: >
  Beacon records what coding agents do across many harnesses, including Claude Code, Codex and Cursor, in one shared event log that can stay on your machine.
source_repo: Asymptote-Labs/agent-beacon
source_url: https://github.com/Asymptote-Labs/agent-beacon
license: MIT
cli_compat: [claude, codex, cursor, gemini, opencode]
maturity: beta
stars: null
eval_score: null
verified_at: 2026-12-25
related: []
tags: [observability, agent-logs, telemetry, security]
folded_into: memory/asymptote-labs-agent-beacon
---
## What it is
A capture layer for agent activity. It collects sessions, prompts, tool calls, commands, file changes, approvals, MCP calls and token use as one event model.

## When to use it
When you run agents in more than one harness and want one log of what they did and used.

## How to install / invoke
On macOS (the README covers Linux and Windows):
```bash
brew update
brew trust asymptote-labs/tap
brew tap asymptote-labs/tap
brew install beacon
beacon endpoint install
```
Local events go to `~/.beacon/endpoint/logs/runtime.jsonl`.

## Notes
- **Pick Local in setup.** Interactive setup preselects Beacon Cloud, and confirming it sends events off the machine.
- The log can hold prompts and commands, so treat it as private.
- Coverage differs by harness. Check the README table for yours.
- README read on 2026-12-25. Not installed or tested by us. Pending verify -> promote.
