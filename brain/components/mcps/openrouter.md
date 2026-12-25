---
name: openrouter
type: mcps
description: >
  OpenRouter's own hosted server. Use when an agent must compare models by live price, latency, data policy and benchmark score, or send a test call.
source_url: https://openrouter.ai/docs/mcp-server
license: unknown
cli_compat: [claude, codex, cursor, opencode]
maturity: stable
stars: null
eval_score: null
verified_at: 2026-12-25
related: [openrouter-mcp, openrouter-model-selector-mcp]
tags: [openrouter, model-selection, pricing, benchmarks, remote]
---
## What it is
The MCP server OpenRouter hosts itself. It looks up models, prices, providers, rankings and benchmark scores. It can also send messages, run batches and generate images, speech and video.

## When to use it
Before you choose a model for a product or a bulk job. Find candidates with `list-models` and `list-benchmarks`. Compare providers with `list-model-endpoints`. Then try your own prompts with `send-message`.

## How to install / invoke
It is a remote server, so there is no package to download. In Claude Code:

```bash
claude mcp add --transport http openrouter https://mcp.openrouter.ai/mcp
claude mcp login openrouter
```

The source page has the steps for other agents.

## Notes
- `send-message`, `send-batch` and the image, speech and video tools can spend credits.
- Sign-in creates a separate API key with a 10 dollar spend cap, which you can change on the approval screen. The key expires within 7 days, so sign in again then.
- An agent that cannot sign in can [send an existing key](https://openrouter.ai/docs/cookbook/coding-agents/generate-images-in-claude-code.md): add `--header "Authorization: Bearer $OPENROUTER_API_KEY"` to the `mcp add` command. On a shared machine, other local processes may see that key, so give it a low spend cap.
- Benchmark scores come from Artificial Analysis and Design Arena. They are not results on your task.
- Listed from the official docs, not run.
