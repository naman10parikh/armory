@AGENTS.md

# Claude Code notes for Armory

What Armory is, its tools, the ONE rule and the hard rules are in `AGENTS.md`, imported above. This file keeps only
what is specific to Claude Code.

## Hooks

- `.claude/settings.json` runs `scripts/hooks/protect-catalog.mjs` before Edit, Write and MultiEdit. A hand-edit to
  `catalog.json` is denied with the reason (hard rule 1); regenerate it with `pnpm catalog` instead.

## The plugin

- `.claude-plugin/plugin.json` ships the Armory MCP server, Armory's own four skills, the two `armory-*` sub-agents and
  one SessionStart reminder (`scripts/hooks/plugin-hooks.json`). It lists no vendored skill or command: 1,400 of them
  would crowd out the user's own. Check it with `claude plugin validate .`.
- `.mcp.json` holds only Armory's own server (`npx -y armory-mcp`), so it is safe for anyone who installs the plugin.

## Working here

- Put each answer whole in the last message of the turn. A note longer than two short sentences before a tool call
  reaches the reader as one line, and the rest is lost.
- Never delete a folder you did not make. Put scratch files in a new folder from `mktemp -d`, because other sessions
  share `$TMPDIR`.
- Never put a cataloged component in `.claude/`. Until 25 December 2026 it held 2,956 of them, and every chat here
  loaded 256 strangers' rules (about a million characters) and listed 804 sub-agents. A test now stops that.
- Run `pnpm test && pnpm eval` before you say a change is done. They skip the tests in `cli/`, `armory-mcp/` and `web/`. After a change there, run that folder's own too: `pnpm -C cli test`, `pnpm -C armory-mcp test` or `node --test "web/test/*.test.mjs"`. For a catalog change, first run
  `pnpm catalog` and `node ingest/surface.mjs --apply`, and commit what both write.
- The nightly loop (`autolab.yml`) commits to `main` mostly between 11:00 and 18:00 UTC. Pull before you start, keep commits small,
  push promptly, and rebase (never force) if a push is rejected.
