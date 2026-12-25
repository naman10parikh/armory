---
name: serena
type: mcps
description: >
  Semantic code retrieval & editing tools for coding agents.
source_repo: davila7/claude-code-templates
source_url: https://github.com/davila7/claude-code-templates/blob/main/cli-tool/components/mcps/devtools/serena.json
license: MIT
cli_compat: [claude]
maturity: beta
stars: null
eval_score: null
verified_at: 2026-05-27
related: []
tags: [devtools, mcps]
---
## What it is
Semantic code retrieval & editing tools for coding agents.

## When to use it
Semantic code retrieval & editing tools for coding agents.

## How to install / invoke
```bash
# Add the mcpServers block to your .claude/settings.json or .mcp.json
curl -sL https://raw.githubusercontent.com/davila7/claude-code-templates/main/cli-tool/components/mcps/devtools/serena.json | jq .mcpServers
```

## Notes
Security: use serena-agent 1.7.0 or later. In 1.6.1 and earlier, opening a hostile repository runs its code ([GHSA-pp25-4cg4-qcr9](https://about.gitlab.com/blog/critical-rce-in-serena/)). This config runs a local copy of Serena, so check that copy's version.

Extracted from [`davila7/claude-code-templates`](https://github.com/davila7/claude-code-templates/blob/main/cli-tool/components/mcps/devtools/serena.json) — devtools category. Type: mcps. Pending verify -> promote.
