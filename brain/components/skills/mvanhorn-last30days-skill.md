---
name: mvanhorn-last30days-skill
type: skills
description: >
  AI agent skill that researches any topic across Reddit, X, YouTube, HN, Polymarket, and the web - then synthesizes a grounded summary
source_repo: mvanhorn/last30days-skill
source_url: https://github.com/mvanhorn/last30days-skill
license: MIT
cli_compat: [claude, codex, cursor, gemini, opencode]
maturity: experimental
stars: 87279
eval_score: null
mentions: 6
verified_at: 2026-10-11
related: []
tags: [sentinel-feed, skills]
forks: 7762
pushed_at: "2026-12-24T06:27:57Z"
---
## What it is
AI agent skill that researches any topic across Reddit, X, YouTube, HN, Polymarket, and the web - then synthesizes a grounded summary

## When to use it
For recent opinion on a topic.

## How to install / invoke
`/plugin marketplace add mvanhorn/last30days-skill` then `/plugin install last30days`. Other agents: `npx skills add mvanhorn/last30days-skill -g`. Needs Python 3.12 or newer.

By default it picks a model provider from the API keys it finds, including keys in your shell. That provider gets your topic and the shortlisted titles, snippets and comments. Set `LAST30DAYS_REASONING_PROVIDER=local` to keep scoring local.

X and Reddit searches can use your logged-in browser session. It asks first, and a yes covers later runs too. Pass `--no-browser-cookies` to block cookie reading for a run. Sources: [README](https://github.com/mvanhorn/last30days-skill/blob/main/README.md) and [CONFIGURATION.md](https://github.com/mvanhorn/last30days-skill/blob/main/CONFIGURATION.md).

## Notes
Contributed by Sentinel through the contributor feed (practitioner mentions), 2026-10-11.
