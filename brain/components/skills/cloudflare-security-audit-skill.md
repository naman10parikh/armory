---
name: cloudflare-security-audit-skill
type: skills
description: >
  Use when you want a full security audit of code you own, with each finding checked by an agent that did not find it.
source_repo: cloudflare/security-audit-skill
source_url: https://github.com/cloudflare/security-audit-skill
license: MIT
cli_compat: [claude, codex, opencode]
maturity: experimental
stars: 90129
eval_score: null
mentions: 2
verified_at: 2026-12-25
related: []
tags: [sentinel-feed, skills, security, audit]
forks: 6215
pushed_at: "2026-12-17T12:50:39Z"
---
## What it is
A coding-agent skill for multi-phase security audits with independently verified, machine-readable findings

## When to use it
You own the code and want a full security audit of it.

## How to install / invoke
For Claude Code:

```bash
git clone https://github.com/cloudflare/security-audit-skill.git ~/src/security-audit-skill
mkdir -p ~/.claude/skills
cp -rL ~/src/security-audit-skill/skills/security-audit ~/.claude/skills/security-audit
```

Then ask for a security audit. It asks before it starts agents.

## Notes
Contributed by Sentinel through the contributor feed (practitioner mentions), 2026-12-25.

The figures are Cloudflare's own, from the README. Armory has not run this skill yet.
- Cost: a full audit of a medium repository takes about 1 to 2.5 hours and 17 to 51 dollars.
- Noise: most high findings were real. About half of the medium and low ones were noise or overstated.
- Coverage: one run finds roughly half of what repeated runs find.
- Safety: run it in a throwaway container or virtual machine. Mount the repository read-only and allow network access only to the model provider.
- The default audit runs no code, so its findings are strong leads, not proof.
