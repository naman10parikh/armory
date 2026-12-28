---
name: openscreen
type: clis-tools
description: >
  Use when an agent or a person needs to record a product demo or walkthrough, add zooms, and export the video.
source_repo: getopenscreen/openscreen
source_url: "https://github.com/getopenscreen/openscreen"
license: MIT
cli_compat: [claude, codex, cursor]
maturity: beta
stars: 10137
eval_score: null
verified_at: 2026-12-25
related: [playwright-cli]
tags: [screen-recording, demo, video, mcp, skill]
mentions: 2
forks: 743
pushed_at: "2026-12-28T16:09:18Z"
---
## What it is
A free, open-source screen recorder for macOS, Windows and Linux. It has a command line, an MCP server and an agent skill.

## When to use it
When a pull request, a launch post or a walkthrough needs a short video of a real screen. For plain browser screenshots, use [[playwright-cli]].

## How to install / invoke
On macOS, install the app, connect Claude Code and add the skill. For other systems, see the README: https://github.com/getopenscreen/openscreen

```bash
brew install --cask openscreen
claude mcp add openscreen -- "/Applications/Openscreen.app/Contents/MacOS/Openscreen" mcp
npx skills add getopenscreen/openscreen --skill openscreen-demo
```

Open a new agent session after this, because new tools only appear there.

From a script, `openscreen` below stands for the app's executable (the path above on macOS). All flags: https://getopenscreen.com/docs/cli/

```bash
openscreen record --duration 20 --project demo.openscreen --json
openscreen export demo.openscreen -o demo.mp4 --auto-zoom --json
```

## Notes
- These commands come from the project's README and docs. They were not run for this page.
- Recording needs a real desktop session. macOS also needs the Screen Recording and Accessibility permissions.
- Auto zoom needs recorded cursor data. A take driven by a script shows a cursor only after `setPointerTrack`.
- The file format and command line can change between releases. The 3.0.0 release candidates are a native rewrite, so back up projects first.
- The original, siddharthvaddem/openscreen, was archived on 17 October 2026. This is its successor.
