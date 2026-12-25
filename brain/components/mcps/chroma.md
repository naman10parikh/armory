---
name: chroma
type: mcps
description: >
  Integrates with Chroma vector database to enable collection management, document operations, and vector search capabilities for knowledge bases and context-aware conversations.
source_repo: chroma-core/chroma-mcp
source_url: https://github.com/chroma-core/chroma-mcp
license: Apache-2.0
cli_compat: [claude, codex, cursor, gemini, opencode]
maturity: beta
stars: 606
verified_at: 2026-12-25
related: []
tags: [mcp, pulsemcp]
forks: 127
pushed_at: "2025-09-17T20:20:13Z"
---
## What it is
Chroma's own MCP server for its vector database. It manages collections and documents and runs vector search.

## When to use it
When an agent needs a searchable knowledge base in a local folder or on a Chroma server you host.

## How to install / invoke
```bash
uvx chroma-mcp --client-type persistent --data-dir /path/to/data
```
With no options, data stays in memory only. Source: https://github.com/chroma-core/chroma-mcp

## Notes
Do not use the `cloud` client type. Chroma Cloud stopped writes on 7 December 2026 and reads on 22 December 2026. The open source database stays under Apache-2.0. Source: https://www.trychroma.com/cloud-wind-down

Discovered via the PulseMCP registry (https://www.pulsemcp.com/servers/chroma). Command from the README, not run. Pending verify -> promote.
