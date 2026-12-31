---
name: lychee
type: clis-tools
description: >
  Use when links in Markdown, HTML or a live website may be dead: a fast command-line checker for docs, CI and pre-commit.
source_repo: lycheeverse/lychee
source_url: https://github.com/lycheeverse/lychee
license: Apache-2.0
cli_compat: [claude, codex, cursor, gemini, opencode]
maturity: beta
stars: 4257
eval_score: null
verified_at: 2026-12-28
related: [gitleaks, linkinator-mcp]
tags: [links, markdown, html, docs, ci, pre-commit]
forks: 269
pushed_at: "2026-12-30T16:52:58Z"
---
## What it is
A link checker written in Rust. It reads Markdown, HTML, CSS, XML and plain text, finds the links in them, and reports the ones that fail. It checks mail addresses only with `--include-mail`.

## When to use it
Before a change to docs or a website ships, or after an agent writes pages that hold links. It fits a CI job or a pre-commit hook, because it exits with code 2 when a link fails.

## How to install / invoke
On macOS (the README has one command for each other system: https://github.com/lycheeverse/lychee#installation):

```bash
brew install lychee
```

Then, from the README:

```bash
# recursively check all links in supported files inside the current directory
lychee .

# check links in specific local file(s):
lychee README.md test.html info.txt
```

A web address in place of a file name checks the links on that page. `--offline` checks local files only, with no network requests. `--format json` prints a report that a script can read.

## Notes
- These commands come from the project's README. They were not run for this page.
- It needs no account. It needs the network, unless you pass `--offline`.
- GitHub limits the requests it accepts. When a file holds many GitHub links, set `GITHUB_TOKEN`. For public repositories, a token with no extra permissions is enough.
- Some sites answer a script with an unusual code, so a good link can fail. The project keeps a list of workarounds: https://github.com/lycheeverse/lychee/blob/master/docs/TROUBLESHOOTING.md
- It does not crawl a site from page to page. For that, use linkinator with `--recurse`, which [[linkinator-mcp]] wraps for agents.
- Size: the v0.25.0 downloads (28 December 2026) are 6.8 to 8.0 MB. On that day the release had no Apple silicon file, and v0.24.2 had one.
- The code is also offered under MIT, at your option.
