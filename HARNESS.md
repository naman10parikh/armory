# Armory's Own Harness — vs. the Catalog

**Two different things live in this repo. Don't confuse them.**

## 🔧 Armory's own harness — the gear that *is* Armory

Install these to give **your** agent the ability to search + pull from the whole registry:

| Piece | Path | What it is |
|---|---|---|
| **Armory MCP server** | `armory-mcp/` | `search_components` / `get_component` / `submit_component` over stdio (pkg `armory-mcp`) |
| **Armory CLI** | `cli/` | `armory search` / `armory install` (pkg `@namanparikh/armory`) |
| **Armory skill** | `armory-skill/` | the `armory` skill — teaches an agent *when + how* to reach into the registry |
| **Armory plugin** | `.claude-plugin/` · `.codex-plugin/` · `.hermes-plugin/` · `opencode.json` · `.gemini/settings.json` · `install.sh` | one-install plugin for **every** harness (Claude Code / Codex / OpenCode / Gemini / Hermes) bundling the MCP + skill + components — see [PLUGIN.md](./PLUGIN.md) |

There is exactly **one** Armory MCP server (`armory-mcp/`). It is **not** one of the cataloged MCPs.

## 📚 The catalog — the 24,356 components Armory *aggregates*

| Piece | Path | What it is |
|---|---|---|
| **The brain** | `brain/` | Obsidian metadata graph (frontmatter + `[[wikilinks]]`) — source of truth |
| **The index** | `catalog.json` | generated, never hand-typed |
| **The actual gear** | `skills/ subagents/ workflows/ hooks/ claudemd-rules/` | the **real files** at repo root |
| **Harness pointers** | `.claude/ .cursor/ .codex/ .opencode/ .gemini/` | a README each: where the files are and the command that installs one. No catalog file sits where a harness would load it |

## The one rule that prevents confusion

- `armory-mcp/` (our **one** server) ≠ `brain/components/mcps/` (the **tens of thousands** we catalog).
- `armory-skill/` and `skills/armory-*` (our **four** skills) ≠ the rest of `skills/` (what we catalog at repo root).

Our gear is prefixed `armory-*`. Everything under `skills/ subagents/ workflows/ hooks/ claudemd-rules/`, `brain/`, and the harness-native dot-folders is *catalog data Armory aggregates from many sources* — no single source is special.
