---
name: anthropics-knowledge-work-plugins
type: clis-tools
description: >
  Use when an agent does office work such as sales, marketing, customer support, finance or legal tasks.
source_repo: anthropics/knowledge-work-plugins
source_url: https://github.com/anthropics/knowledge-work-plugins
license: Apache-2.0
cli_compat: [claude]
maturity: experimental
stars: 38599
eval_score: null
mentions: 2
verified_at: 2026-12-25
related: []
tags: [sentinel-feed, clis-tools, plugin, sales, marketing]
forks: 4361
pushed_at: "2026-12-18T19:16:27Z"
---
## What it is
Open source repository of plugins primarily intended for knowledge workers to use in Claude Cowork

## When to use it
Pick one plugin by role. The README lists 11: productivity, sales, customer-support, product-management, marketing, legal, finance, data, enterprise-search, bio-research and cowork-plugin-management.

## How to install / invoke
In Claude Code (for another role, replace `sales` with its plugin name):

```bash
claude plugin marketplace add anthropics/knowledge-work-plugins
claude plugin install sales@knowledge-work-plugins
```

In Cowork, install from https://claude.com/plugins/.

## Notes
Contributed by Sentinel through the contributor feed (practitioner mentions), 2026-12-25.
- Install steps come from the README. Armory has not run these plugins yet.
