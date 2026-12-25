---
name: garrytan-gbrain
type: memory
description: >
  Agent memory over Markdown notes, indexed in a local PGLite or Postgres database, with keyword, vector and link search
source_repo: garrytan/gbrain
source_url: https://github.com/garrytan/gbrain
license: MIT
cli_compat: [claude, codex, cursor, gemini, opencode]
maturity: experimental
stars: 34638
eval_score: null
mentions: 19
verified_at: 2026-09-02
related: []
tags: [sentinel-feed]
forks: 5131
pushed_at: "2026-12-24T14:16:20Z"
---
## What it is
A memory system for agents. Notes stay as Markdown files, and a database indexes them.
The database is Postgres, or PGLite, a small Postgres that runs on your own machine.

## When to use it
When file search over a large set of notes has started to miss. Skip it when the notes fit cheaply in one prompt.
First test it on your own questions against file search and plain hybrid search (keywords plus embeddings).
The [project's own tests](https://github.com/garrytan/gbrain-evals) are mixed, and used older versions:

- It beat file search by 9.3 points with Opus, on personal notes asked about in different words.
- It trailed plain hybrid search by 7.7 points in one study, mostly on renamed entities and changed facts.
- It trailed file search by 16.25 points on hard questions where sources disagree.

## How to install / invoke
`bun install -g github:garrytan/gbrain#stable`, then `gbrain setup claude-code`
([README](https://github.com/garrytan/gbrain)). The npm package named `gbrain` is unrelated.

- Setup starts with keyword search only. Add embeddings before you judge its vector search.
- Local PGLite allows one writer. Several chats at once need Postgres or a shared server.
- Start on a copy of the notes, and read the known issues in the [releases](https://github.com/garrytan/gbrain/releases) first.
  Two that can lose data were still open in v0.60.887.0:
  - `gbrain enrich` can drop text you wrote (#13874). Do not run it, and leave the nightly `cycle.enrich_thin` step off, its default.
  - `gbrain pages purge-deleted --yes` ignores your retention setting and always uses 72 hours (#14116). Do not run it.

## Notes
Surfaced by the Sentinel→Armory feed (practitioner mentions), 2026-09-02. Pending verify → promote.
Source pages read 2026-12-25; not run by us. Check the releases page for the two bugs before use.
Do not cite its older search scores (49.1% precision, +31.4 points). The project
[says not to](https://github.com/garrytan/gbrain/blob/master/docs/architecture/RETRIEVAL.md).
