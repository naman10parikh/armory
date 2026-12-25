---
name: framejam
type: mcps
description: >
  Local review page for agent-made video. Click a frame, say what to change, and your coding agent gets the note over MCP.
source_repo: moritzkremb/framejam
source_url: https://github.com/moritzkremb/framejam
license: MIT
cli_compat: [claude, cursor, codex]
maturity: experimental
stars: 92
eval_score: null
verified_at: 2026-12-25
related: [frame-io]
tags: [mcp, video, review]
forks: 11
pushed_at: "2026-12-14T08:08:41Z"
mentions: 1
---
## What it is
A review page on your own machine for video made by a coding agent. It works with Hyperframes, Remotion, or any tool that renders an mp4.

## When to use it
When an agent edits or renders a video and you want to point at a frame instead of describing it in chat.

## How to install / invoke
Needs Node 22 or newer and ffmpeg.

- Guided setup: `npx -y framejam install claude` (or `cursor`, `codex`)
- MCP server only: `npx -y framejam --stdio`

## Notes
- Projects and comments stay in `~/.framejam` unless you share them or turn on its cloud.
- It contacts framejam.ai and npm for previews and updates. To stop the update checks, set `FRAMEJAM_NO_UPDATE_CHECK=1` and `FRAMEJAM_CATALOG_URL=off`.
- The project began in October 2026. Listed from its README, not run.
