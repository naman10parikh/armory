---
name: vercel-labs-agent-browser
type: clis-tools
description: >
  Browser automation CLI for AI agents
source_repo: vercel-labs/agent-browser
source_url: https://github.com/vercel-labs/agent-browser
license: Apache-2.0
cli_compat: [claude, codex, cursor, gemini, opencode]
maturity: experimental
stars: 56685
eval_score: null
mentions: 12
verified_at: 2026-12-25
related: []
tags: [sentinel-feed]
forks: 3906
pushed_at: "2026-12-22T04:42:00Z"
---
## What it is
Browser automation CLI for AI agents

## When to use it
To click through a web flow or drive an Electron app.

## How to install / invoke
`npm install -g agent-browser`, then `agent-browser install` (gets Chrome). Guide: `agent-browser skills get core`.

For an Electron app on macOS, quit it first: the port flag only works at launch. Then run `open -a "Slack" --args --remote-debugging-port=9222` and `agent-browser connect 9222` ([source](https://raw.githubusercontent.com/vercel-labs/agent-browser/main/skill-data/electron/SKILL.md)).

## Notes
Surfaced by the Sentinel→Armory feed (practitioner mentions), 2026-09-02. Pending verify → promote.
