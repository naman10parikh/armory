---
name: oraios-serena
type: mcps
description: >
  Provides intelligent code analysis and manipulation across multiple programming languages through language server protocols, enabling developers to explore, understand, and refactor complex codebases.
source_repo: oraios/serena
source_url: https://github.com/oraios/serena
license: unknown
cli_compat: [claude, codex, cursor, gemini, opencode]
maturity: beta
stars: 32368
verified_at: 2026-05-26
related: []
tags: [mcp, pulsemcp]
forks: 2240
pushed_at: "2026-12-14T21:40:42Z"
mentions: 1
---
## What it is
MCP server `Serena`, catalogued on PulseMCP. Provides intelligent code analysis and manipulation across multiple programming languages through language server protocols, enabling developers to explore, understand, and refactor complex codebases.

## When to use it
Provides intelligent code analysis and manipulation across multiple programming languages through language server protocols, enabling developers to explore, understand, and refactor complex codebases.

## How to install / invoke
See the source for the `mcpServers` config block (command + args). Source: https://github.com/oraios/serena

Use serena-agent 2.0.0 or later. In older versions, opening a hostile project can run its code, even if you limit which project folders Serena trusts. Version 1.7.0 fixed [one hole](https://github.com/oraios/serena/security/advisories/GHSA-pp25-4cg4-qcr9). Version 2.0.0 fixed [a second](https://github.com/oraios/serena/security/advisories/GHSA-pp6p-xvxf-8hhx).

## Notes
Discovered via the PulseMCP registry (https://www.pulsemcp.com/servers/oraios-serena). License not declared in registry metadata — confirm before production use. Pending verify -> promote.
