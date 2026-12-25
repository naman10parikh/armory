---
name: microsoft-cuawright
type: clis-tools
description: >
  Turn a repeated browser task into a Playwright script. Formerly Webwright.
source_repo: microsoft/CUAWright
source_url: https://github.com/microsoft/CUAWright
license: MIT
cli_compat: [claude, codex, cursor, gemini, opencode]
maturity: experimental
stars: 6122
eval_score: null
mentions: 1
verified_at: 2026-12-25
related: []
tags: [sentinel-feed, clis-tools]
forks: 391
pushed_at: "2026-10-27T03:03:47Z"
---
## What it is
A browser and desktop agent framework. The browser part is MIT; the desktop runtime is Apache-2.0.

## When to use it
When a browser task repeats. For one action: `playwright-cli`.

## How to install / invoke
In a clone (Python 3.10+): `pip install -e .`, `playwright install chromium`.
Claude Code: `/plugin marketplace add microsoft/Webwright`, `/plugin install cuawright@cuawright`, restart, `/cuawright:craft`. Not run here.
The plugin needs no extra model API key; the standalone command does. Watch tokens: on one task the Codex skill used 3.29M, the standalone 0.42M ([README](https://github.com/microsoft/CUAWright#readme)).

## Notes
Contributed by Sentinel through the contributor feed (practitioner mentions), 2026-10-10.
