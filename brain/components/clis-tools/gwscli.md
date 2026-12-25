---
name: gwscli
type: clis-tools
description: >
  Use when an agent needs Gmail, Calendar, Drive, Docs, Sheets, Slides, Chat, Contacts or Tasks from the terminal through Google's supported Workspace CLI.
source_url: https://developers.google.com/workspace/guides/workspace-cli
license: unknown
cli_compat: [claude, codex]
maturity: stable
stars: null
eval_score: null
verified_at: 2026-12-25
related: [gws-shared]
tags: [google-workspace, gmail, google-drive, cli]
---
## What it is
Google's supported command line tool for Google Workspace, built for AI agents. Generally available since 24 November 2026.

## When to use it
When an agent must read or act on Google Workspace data. Use the community tool `gws` (see [[gws-shared]]) only for API methods `gwscli` lacks, or for direct service account key files.

## How to install / invoke
```bash
npm install -g @googleworkspace/gwscli   # needs Node.js 22 or later
gwscli auth setup      # asks for the path to your OAuth client secret JSON file
gwscli auth login --bundle=readonly      # start read-only
gwscli skills install --dir ~/.claude/skills
```

## Notes
- These commands come from Google's guide. They were not run for this page.
- Commands and output can change without backward compatibility.
- Google says its Claude Code and Codex setup notes are not yet verified end to end.
- Email and shared files can carry prompt injection. Add write scopes only for the services you need. Security filters are set on the Google Cloud project.
- The npm package is marked UNLICENSED and lists no source repository.
- Moving from `gws`: see https://github.com/googleworkspace/cli.
