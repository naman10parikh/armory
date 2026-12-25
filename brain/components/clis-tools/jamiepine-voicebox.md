---
name: jamiepine-voicebox
type: clis-tools
description: >
  The open-source AI voice studio. Clone, dictate, create.
source_repo: jamiepine/voicebox
source_url: https://github.com/jamiepine/voicebox
license: MIT
cli_compat: [claude, codex, cursor, gemini, opencode]
maturity: experimental
stars: 63621
eval_score: null
mentions: 2
verified_at: 2026-10-11
related: []
tags: [sentinel-feed, clis-tools]
forks: 8089
pushed_at: "2026-12-16T05:30:15Z"
---
## What it is
A local app that clones voices, speaks and transcribes. Agents use it through its MCP server. That server has [no login](https://docs.voicebox.sh/overview/mcp-server): any program on the same machine can call it and have it transcribe any audio file there. The source is MIT; the built app also bundles GPL-3.0 parts. One optional voice model, OmniVoice, is [not for commercial use](https://github.com/jamiepine/voicebox#readme), and neither is its output.

## When to use it
To transcribe or speak without a cloud API.

## How to install / invoke
Open the app, then: `claude mcp add --transport http voicebox http://127.0.0.1:17493/mcp --header "X-Voicebox-Client-Id: claude-code"`

## Notes
Contributed by Sentinel through the contributor feed (practitioner mentions), 2026-10-11.
