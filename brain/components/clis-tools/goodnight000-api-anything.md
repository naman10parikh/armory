---
name: goodnight000-api-anything
type: clis-tools
description: >
  Turn any website into an API your agent can call. Learns from the site's own frontend, heals itself when the site changes.
source_repo: goodnight000/api-anything
source_url: https://github.com/goodnight000/api-anything
license: MIT
cli_compat: [claude, codex, cursor, gemini, opencode]
maturity: experimental
stars: 4681
eval_score: null
mentions: 1
verified_at: 2026-12-25
related: []
tags: [sentinel-feed, clis-tools]
forks: 615
pushed_at: "2026-12-25T06:53:01Z"
---
## What it is
Turn any website into an API your agent can call. Learns from the site's own frontend, heals itself when the site changes.

## When to use it
When an agent reads the same public site often and it has no API.

## How to install / invoke
`npx -y api-anything setup --local-only` (Node 22.13+). Without the flag, searches go to a shared catalog, even if you decline sharing. Check the domain of each catalog match: [the registry cannot tell a lookalike from the real site](https://github.com/goodnight000/api-anything/blob/main/docs/REGISTRY.md).

## Notes
It does not solve CAPTCHAs.
Contributed by Sentinel through the contributor feed (practitioner mentions), 2026-12-25.
