---
name: cursor-pstack
type: skills
description: >
  Use when an agent must follow a set engineering playbook and prove its work on the running app before it says done.
source_repo: cursor/plugins
source_url: https://github.com/cursor/plugins/tree/main/pstack
license: MIT
cli_compat: [claude, cursor]
maturity: experimental
eval_score: null
verified_at: 2026-12-25
related: [backnotprop-pstack, mattpocock-skills]
tags: [skills, verification, testing, playbooks]
---
## What it is
A plugin by poteto, kept in Cursor's plugins repository. It has 22 playbooks and 24 short principles. One principle, prove-it-works, tells the agent to run the feature and read the real output. "It compiles" does not count.

## When to use it
Use it when agents report work as done and nobody reads every change. If the project has no scripted way to prove the app works, start with `create-verification-skill`. It writes a local verify skill with a feature map.

## How to install / invoke
Claude Code:

```text
/plugin marketplace add cursor/plugins
/plugin install pstack@cursor-plugins
/pstack:poteto-mode
```

Cursor:

```text
/add-plugin pstack
/poteto-mode
```

## Notes
- Claude Code adds the `pstack:` prefix to every command. It skips steps that need Cursor-only features, and says so.
- These are instructions, not a hard stop. Add your own hook if a check must block.
- Runs can start several subagents, so token use climbs fast: https://flaviocopes.com/pstack.md
- backnotprop-pstack is a different repository with the same short name.
- README read on 2026-12-25. Armory has not run this plugin yet.
