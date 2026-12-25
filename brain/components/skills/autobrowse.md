---
name: autobrowse
type: skills
description: >
  Use when an agent will repeat the same web task on the same site and you want the working path saved as a skill. Not for one-off tasks or bulk extraction.
source_repo: browserbase/skills
source_url: https://github.com/browserbase/skills/tree/main/skills/autobrowse
license: MIT
cli_compat: [claude]
maturity: beta
stars: null
eval_score: null
verified_at: 2026-12-25
related: [browser-automation]
tags: [browser, automation, web, self-improving, skills]
---
## What it is
A skill that runs a browser task, reads the trace, edits its own `strategy.md` and tries again, five times by default. It then saves the path it found as a new skill, at `~/.claude/skills/<task>/SKILL.md`.

## When to use it
For a site task you will run many times, where a plain page fetch comes back empty or gated.

## How to install / invoke
```bash
npm install -g browse
npx skills add https://github.com/browserbase/skills --skill autobrowse
# run npm install in the installed skill folder, then in Claude Code:
# /autobrowse --task my-task
```

## Notes
- Needs Node.js 18+, the `browse` CLI and `ANTHROPIC_API_KEY`. Only bot-protected sites need a Browserbase key.
- A saved skill is not proof that it works. It saves after 2 passes in the last 3 tries, or at the try limit without a clean pass. Run it once before you rely on it.
- Wrong tool for bulk extraction. In [Browserbase's own test](https://www.browserbase.com/blog/autobrowse), a 167-row page was still incomplete after 4 tries and about $24. About 200 lines of Python did it.
- [skills.sh](https://www.skills.sh/browserbase/skills/autobrowse) showed warnings from Socket and Snyk on 2026-12-25. Vet it before you install.
- Not installed or tested by us. Pending verify -> promote.
