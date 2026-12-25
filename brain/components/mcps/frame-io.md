---
name: frame-io
type: mcps
description: >
  Official hosted Frame.io server. Search and manage video assets, versions and shares, and read or write review comments.
source_url: https://developer.frame.io/platform/docs/mcp/frame-io-mcp
license: unknown
cli_compat: [claude]
maturity: beta
stars: null
eval_score: null
verified_at: 2026-12-25
related: [frame-io-mcp, frame-io-agent]
tags: [mcp, video, review, official, remote]
---
## What it is
Frame.io's own hosted MCP server. It has 23 tools, including `read_comments` and `write_comments`.

## When to use it
When people review a video in Frame.io and an agent should read their comments and act on them.

## How to install / invoke
In Claude Desktop, add a custom connector with `https://mcp.frame.io/v1/mcp`. Then sign in with your Adobe ID.

## Notes
- Legacy Frame.io accounts are not supported.
- The agent acts with your own permissions, and some deletions are permanent.
- The official page gives no steps for Claude Code.
- Listed from the official docs, not run.
