---
name: mksglu-context-mode
type: mcps
description: >
  Reduces context consumption by 98% through sandboxed code execution and SQLite-based session continuity with FTS5 search.
source_repo: mksglu/context-mode
source_url: https://github.com/mksglu/context-mode
license: Elastic-2.0
cli_compat: [claude, codex, cursor, gemini, opencode]
maturity: beta
stars: 44274
verified_at: 2026-05-26
related: []
tags: [mcp, pulsemcp]
forks: 2916
pushed_at: "2026-12-24T07:37:58Z"
mentions: 2
---
## What it is
MCP server `Context Mode`. Runs tool calls in a sandbox and indexes full output in local SQLite with FTS5 search.

## When to use it
When large tool output fills the context.

## How to install / invoke
```sh
claude plugin marketplace add mksglu/context-mode
claude plugin install context-mode@context-mode
```
Other agents: `npm i -g context-mode`, then `context-mode setup`. Needs Node 24.15.0 or later.

## Notes
Discovered via the PulseMCP registry (https://www.pulsemcp.com/servers/mksglu-context-mode). Elastic License 2.0: do not offer it as a hosted service. Savings figures are self-reported. Open bug on 2026-12-25: [stderr is dropped when a command exits 0](https://github.com/mksglu/context-mode/issues/1650). Pending verify -> promote.
