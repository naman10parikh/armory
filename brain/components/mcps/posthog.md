---
name: posthog
type: mcps
description: >
  Integrates with PostHog product analytics to query analytics data, manage feature flags, create insights, run experiments, and track errors.
source_repo: posthog/posthog
source_url: https://github.com/posthog/posthog/tree/HEAD/services/mcp
license: unknown
cli_compat: [claude, codex, cursor, gemini, opencode]
maturity: beta
stars: 34696
verified_at: 2026-05-26
related: []
tags: [mcp, pulsemcp]
mentions: null
---
## What it is
MCP server `PostHog`, catalogued on PulseMCP. Integrates with PostHog product analytics to query analytics data, manage feature flags, create insights, run experiments, and track errors.

## When to use it
When an agent should read or change data in a PostHog project.

## How to install / invoke
In Claude Code: `claude mcp add --transport http posthog https://mcp.posthog.com/mcp -s user`

Log in when prompted, or send a personal API key as a Bearer token. Connecting is free; some tools use a model and may be billed. Docs: https://posthog.com/docs/model-context-protocol

## Notes
Discovered via the PulseMCP registry (https://www.pulsemcp.com/servers/posthog). License not declared in registry metadata — confirm before production use. Pending verify -> promote.
