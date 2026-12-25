---
name: ce-proof
type: skills
description: >
  Use when a person needs to comment on or suggest edits to a markdown draft an agent wrote, and the agent must read those marks back and resolve them.
source_repo: EveryInc/compound-engineering-plugin
source_url: https://github.com/EveryInc/compound-engineering-plugin/blob/main/skills/ce-proof/SKILL.md
license: MIT
cli_compat: [claude]
maturity: beta
eval_score: null
verified_at: 2026-12-25
related: [compound-engineering-plugin]
tags: [markdown, review, comments, collaboration]
---
## What it is
A skill for Proof, a hosted markdown editor shared by people and agents. The agent publishes a draft, people comment and suggest edits, and the agent reads them back over HTTP.

## When to use it
A markdown draft needs inline human review. Do not use it for private drafts.

## How to install / invoke
```bash
git clone --depth 1 https://github.com/EveryInc/compound-engineering-plugin.git ~/src/compound-engineering-plugin
mkdir -p .claude/skills
cp -r ~/src/compound-engineering-plugin/skills/ce-proof .claude/skills/ce-proof
```

## Notes
- Treat a shared doc as public. Keep secrets and private text out.
- Edits and comments need an access token, or the share token from the link for a doc you do not own. Treat both as credentials.
- Nothing syncs back to the local file by itself. The agent has to pull the reviewed text.
- Keep the original in git.
- Armory has read this skill but not run it.
