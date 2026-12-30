---
name: gitleaks
type: clis-tools
description: >
  Use when keys, tokens or passwords may have slipped into files or Git history: a command-line scan, also as a pre-commit check.
source_repo: gitleaks/gitleaks
source_url: https://github.com/gitleaks/gitleaks
license: MIT
cli_compat: [claude, codex, cursor, gemini, opencode]
maturity: stable
stars: 32260
eval_score: null
verified_at: 2026-12-28
related: [trufflesecurity-trufflehog, lychee]
tags: [security, secrets, git, pre-commit, ci]
forks: 2532
pushed_at: "2026-12-09T04:11:55Z"
---
## What it is
A scanner that finds passwords, API keys and tokens by pattern. It reads Git repositories, folders, single files and piped text.

## When to use it
Before a repository goes public, before each commit, and after an agent has edited configuration files.

## How to install / invoke
On macOS (Docker and a source build are in the README: https://github.com/gitleaks/gitleaks#installing):

```bash
brew install gitleaks
```

Then scan. `git` reads the whole history, `dir` reads the files as they are now, and `stdin` reads piped text.

```bash
gitleaks git -v
gitleaks dir -v path_to_directory_or_file
cat some_file | gitleaks -v stdin
```

As a pre-commit check, first install pre-commit (https://pre-commit.com/#install) and save this as `.pre-commit-config.yaml`. Then run `pre-commit autoupdate`, which moves `rev` to the newest release, and `pre-commit install`.

```yaml
repos:
  - repo: https://github.com/gitleaks/gitleaks
    rev: v8.24.2
    hooks:
      - id: gitleaks
```

## Notes
- These commands come from the project's README. They were not run for this page.
- The README asks for no account and no server. A scan exits with code 1 when it finds something.
- Add `--redact` when an agent or a CI log will read the result. Without it, `-v` prints the secret itself.
- A key that was ever committed stays in the history. Revoke it, because deleting the line is not enough.
- The project is feature complete. Its README says that future releases bring security patches only, and it points to a successor, Betterleaks: https://github.com/betterleaks/betterleaks
- Best alternative: [[trufflesecurity-trufflehog]], when you must know whether a found key still works. It can log in to check, and it is AGPL-3.0.
- Size: the v8.30.1 downloads (21 March 2026) are 7.5 to 8.4 MB.
