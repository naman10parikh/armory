---
name: code-modernization
type: skills
description: >
  Use when you rewrite or upgrade legacy code and need proof that the new code behaves like the old code.
source_repo: anthropics/claude-plugins-official
source_url: https://github.com/anthropics/claude-plugins-official/tree/main/plugins/code-modernization
license: Apache-2.0
cli_compat: [claude]
maturity: beta
eval_score: null
verified_at: 2026-12-25
related: []
tags: [plugin, legacy-code, migration, testing, verification]
---
## What it is
Anthropic's Claude Code plugin for legacy rewrites. It assesses the old code, maps it, extracts its rules, builds the new version and checks the result.

## When to use it
A legacy rewrite or upgrade, above all when you do not trust the tests yet.

## How to install / invoke
In Claude Code:

```text
/plugin install code-modernization@claude-plugins-official
/code-modernization:modernize
```

## Notes
- The verify step has a canary. It breaks one line of the new code on purpose, and the tests must then fail.
- A script computes the verdict, not the model. Each module is PROVEN, PARTLY PROVEN or NOT PROVEN.
- A module where nothing ran is NOT PROVEN.
- If the old system cannot run where you work, the best verdict is PARTLY PROVEN.
- Install steps come from the README. Armory has not run this plugin yet.
