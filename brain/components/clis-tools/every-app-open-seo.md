---
name: every-app-open-seo
type: clis-tools
description: >
  Use when an agent needs live search data for a site, without a Semrush or Ahrefs seat. Covers keyword research,
  rank tracking, competitor and backlink research, and Google Search Console performance.
source_repo: every-app/open-seo
source_url: https://github.com/every-app/open-seo
license: MIT
cli_compat: [claude, codex, cursor, gemini, opencode]
maturity: beta
stars: 31395
eval_score: null
mentions: 1
verified_at: 2026-12-25
related: [dataforseo, seo-audit]
tags: [sentinel-feed, clis-tools, seo, keyword-research, rank-tracking, backlinks, marketing]
forks: 4615
pushed_at: "2026-12-24T21:58:56Z"
---

## What it is
An open source SEO platform with an MCP server. It covers keyword research, backlinks, rank tracking and Google
Search Console. Its plugin adds the MCP connection and skills such as `seo-audit` and `keyword-research`.

## When to use it
When a live site needs search traffic and the agent needs real search numbers. To check only a page's own tags and
structure, use [[seo-audit]], which needs no paid data. For the raw data API, see [[dataforseo]].

## How to install / invoke
Claude Code, with the skills ([setup](https://openseo.so/docs/agent-setup)):

```
/plugin marketplace add every-app/open-seo
/plugin install openseo@openseo
```

Codex, with the skills. The last command signs you in:

```bash
codex plugin marketplace add every-app/open-seo
codex plugin add openseo@openseo
codex mcp login openseo
```

The hosted MCP server alone in Claude Code, without the skills ([docs](https://openseo.so/docs/mcp)):

```bash
claude mcp add --transport http --scope user openseo https://app.openseo.so/mcp
```

Sign-in is OAuth in the browser. To run without a browser, create a key under Settings, API keys. Then add
`--header "Authorization: Bearer $OPENSEO_API_KEY"` to that command.

## Notes
The code is free; the data is not. Hosted plans start at $10 a month with $10 of usage. Each action costs the data
price plus 28 percent ([pricing](https://openseo.so/pricing), read 25 December 2026). To self-host, bring your own
DataForSEO key, pay DataForSEO directly, and use your own server's address.

Contributed by Sentinel through the contributor feed (practitioner mentions), 2026-10-11.
