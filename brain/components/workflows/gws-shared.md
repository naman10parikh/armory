---
name: gws-shared
type: workflows
description: >
  gws CLI: Shared patterns for authentication, global flags, and output formatting.
source_repo: davila7/claude-code-templates
source_url: https://github.com/davila7/claude-code-templates/blob/main/cli-tool/components/commands/google-workspace/gws-shared.md
license: MIT
cli_compat: [claude]
maturity: beta
stars: null
eval_score: null
verified_at: 2026-05-27
related: [gwscli]
tags: [google-workspace, workflows]
---
## What it is
gws CLI: Shared patterns for authentication, global flags, and output formatting.

## When to use it
Use this if you already work with `gws`, a community project. Google supports a separate tool built for agents, [`gwscli`](https://developers.google.com/workspace/guides/workspace-cli), and encourages `gws` users to move to it. In `gws`, `--sanitize` needs a template from Model Armor, Google Cloud's prompt injection filter, and only warns by default. To block, set [`GOOGLE_WORKSPACE_CLI_SANITIZE_MODE=block`](https://github.com/googleworkspace/cli). Even then, if the scan itself fails, `gws` prints a warning and [returns the content unscanned](https://github.com/googleworkspace/cli/blob/main/crates/google-workspace-cli/src/executor.rs).

## How to install / invoke
```bash
# Copy the command into your project's .claude/commands/
curl -sL https://raw.githubusercontent.com/davila7/claude-code-templates/main/cli-tool/components/commands/google-workspace/gws-shared.md -o .claude/commands/gws-shared.md
```

## Notes
Extracted from [`davila7/claude-code-templates`](https://github.com/davila7/claude-code-templates/blob/main/cli-tool/components/commands/google-workspace/gws-shared.md) — google-workspace category. Type: workflows. Pending verify -> promote.
