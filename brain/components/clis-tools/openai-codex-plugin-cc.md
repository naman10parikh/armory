---
name: openai-codex-plugin-cc
type: clis-tools
description: >
  Use when you want Codex to review Claude Code's work, or to hand Codex a task, without leaving Claude Code.
source_repo: openai/codex-plugin-cc
source_url: https://github.com/openai/codex-plugin-cc
license: Apache-2.0
cli_compat: [claude]
maturity: experimental
stars: 36166
eval_score: null
mentions: 5
verified_at: 2026-12-25
related: []
tags: [sentinel-feed, clis-tools, plugin, code-review]
forks: 2509
pushed_at: "2026-07-08T00:17:31Z"
---
## What it is
Use Codex from Claude Code to review code or delegate tasks.

## When to use it
Review: `/codex:review`. Challenge the design: `/codex:adversarial-review`. Delegate: `/codex:rescue`. Move the session to Codex: `/codex:transfer`

## How to install / invoke
`/plugin marketplace add openai/codex-plugin-cc`, `/plugin install codex@openai-codex`, `/reload-plugins`, `/codex:setup`

## Notes
Contributed by Sentinel through the contributor feed (practitioner mentions), 2026-12-25.
- Needs Node.js 18.18 or later, and a ChatGPT subscription (Free counts) or an OpenAI API key. Every plugin run [counts toward your Codex usage limits](https://github.com/openai/codex-plugin-cc#readme).
- The optional review gate can start a long Claude and Codex loop and drain usage limits quickly. Turn it on only while you watch the session.
- Install steps come from the README. Armory has not run this plugin yet.
