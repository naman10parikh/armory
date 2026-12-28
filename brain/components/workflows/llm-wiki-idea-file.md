---
name: llm-wiki-idea-file
type: workflows
description: >
  Use when an agent should keep what it reads: paste this short note, and it builds and maintains its own wiki of linked Markdown pages.
source_url: https://gist.github.com/karpathy/442a6bf555914893e9891c11519de94f
license: unknown
cli_compat: [claude, codex, cursor, gemini, opencode]
maturity: experimental
eval_score: null
verified_at: 2026-12-28
related: [agricidaniel-claude-obsidian, astro-han-karpathy-llm-wiki, crow-hq-llm-wiki-v2, shannhk-llm-wikid, sumitroajiprabowo-llm-wiki, llm-wiki-mcp, wadachi, tobi-qmd]
tags: [knowledge-base, wiki, markdown, memory, prompt]
---
## What it is
A 12 KB note, published on 4 April 2026, that describes a pattern and not a program. It calls itself an idea file: you paste it into your own agent, and the agent works out the details with you.

The agent reads each source once and files it into a wiki that it maintains itself. The pattern has three layers:

- **Raw sources:** the agent reads them and never changes them.
- **The wiki:** linked Markdown pages that the agent writes, with an index and a log.
- **The rules file:** `CLAUDE.md` or `AGENTS.md`, which says how the wiki is built and maintained.

It has three operations: ingest a source, answer a question, and lint the wiki for contradictions, old claims and pages that nothing links to.

## When to use it
When you read about one subject for weeks and want the answers to build up. Without a wiki, the agent searches the same files again for each question.

## How to install / invoke
There is nothing to install. The note asks you to copy it into your agent. To save it as a file first:

```bash
curl -sSL https://gist.githubusercontent.com/karpathy/442a6bf555914893e9891c11519de94f/raw -o llm-wiki.md
```

Ready-made tools built on the idea:

- [[agricidaniel-claude-obsidian]]: for Obsidian with Claude Code. It has the most stars of this group.
- [[astro-han-karpathy-llm-wiki]]: one agent skill for Claude Code, Cursor and Codex.
- [[crow-hq-llm-wiki-v2]]: a small classifier files each item, so the model only writes. It has an MCP server, a Python library and a command line.
- [[sumitroajiprabowo-llm-wiki]] and [[llm-wiki-mcp]]: small MCP servers, for any client that speaks MCP.

## Notes
- The note states no license, so link to it. Do not copy its text into a public repository.
- It is abstract on purpose. Folder names, page formats and tools are left to you and your agent.
- By its own account, a plain index file is enough for about 100 sources and some hundreds of pages. After that it suggests a local search engine, [[tobi-qmd]].
- One source can touch 10 to 15 pages, so the cost comes when you add a source and not when you ask.
- The agent writes every page, so a wrong summary stays until somebody reads it. The note's author reads the summaries as they arrive.
- Best alternative: [[tobi-qmd]] alone, when you want to search documents as they are and maintain no pages.
