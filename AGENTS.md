# AGENTS.md — Armory

> Operational guide for AI agents (and humans) working **in this repo**. Follows the
> [agentsmd](https://agents.md) convention. For the deeper map see [`STRUCTURE.md`](./STRUCTURE.md);
> for the catalog-vs-own-harness split see [`HARNESS.md`](./HARNESS.md). Claude Code reads
> [`CLAUDE.md`](./CLAUDE.md), which points back here.

## What Armory is

Armory is the open-source, agent-native **registry of every harness component** — MCPs, skills, hooks,
sub-agents, identity files, memory patterns, rules, CLIs, eval frameworks, observability, infrastructure, and
the workflows that compose them (12 categories, 63,000+ components; `armory list` prints the counts of your copy). One armory an agent reaches into to grab
exactly the gear it needs. _For agents, by agents, of agents._ Live: `armory-murex.vercel.app`. Its keeper persona
is **Armiger** ([`SOUL.md`](./SOUL.md)).

## Its tools, and how to call them

**Command line** (`armory`): `npm i -g @namanparikh/armory`, or `npx -y @namanparikh/armory <command>`, or straight
from GitHub with `npx -y -p github:naman10parikh/armory armory <command>`. Every command takes `--help`. Until the next npm
release, `memory-search` and `runs` need the GitHub form, and `sandbox-run` needs a built clone (`node cli/dist/index.js`).

| Command | What it does |
| --- | --- |
| `search <query>` | Rank components by name, tags and description, with the Universal score (`--json` for agents) |
| `rank` | Leaderboard by Universal score or another axis, by shelf and domain (`--json`) |
| `get <name>` | Print a component's full page: source, licence, stars, how to install |
| `install <name>` | Add an MCP server, skill, sub-agent, rule, workflow or hook file to this harness (`--cli claude\|cursor\|codex\|opencode\|gemini`, `--dry-run`) |
| `init` | Add the Armory MCP server to this harness's MCP config. Until the next npm release use the npm form: a clone answers that the server is not on npm, and the GitHub form writes a command that does not start |
| `submit --file <path>` | Validate a component file and stage it in `incoming/` (only in a built clone) |
| `list` | Counts and names, by type |
| `sandbox-run <name>` | Look for install-time code in a component's repository, inside an isolated E2B sandbox; it also says what it did not read (needs `E2B_API_KEY`) |
| `memory-search <query>` | BM25 over `MEMORY.md`, `SOUL.md`, the operating docs, and strangers' cards in `memory/` and `identity/` |
| `runs` | The audit trail of install, submit and sandbox-run (`logs/runs.jsonl` in a clone) |

Components of several types can share a name. `get`, `install`, `sandbox-run` and the MCP tool `get_component` then take
the one with the most stars, say so, and name the others. Ask for one of those as `<type>/<name>` (`skills/playwright`). The npm releases do not do this yet: they name no others, and there `install` with a `<type>/<name>` takes the closest match, often another component. Use the GitHub form.

**MCP server** (`armory-mcp`, stdio): `npx -y armory-mcp`. Tools: `search_components`, `get_component`,
`rank_components`, `submit_component`.

**Skills:** [`armory-skill/`](./armory-skill/SKILL.md) (find and install the right component),
[`armory-vet-component`](./skills/armory-vet-component/SKILL.md) (check one before installing),
[`armory-submit`](./skills/armory-submit/SKILL.md) (add a missing one),
[`armory-restock`](./skills/armory-restock/SKILL.md) (refresh the registry the way the nightly loop does).

**Plugin:** one bundle for Claude Code, Codex, OpenCode and Hermes, and the MCP server alone for Gemini (`.claude-plugin/` and its twins; see
[`PLUGIN.md`](./PLUGIN.md)).

**Sub-agents:** `.claude/agents/armory-curator.md` (reviews candidates before promotion) and
`.claude/agents/armory-catalog-auditor.md` (audits the whole catalog). Nothing from the catalog sits in `.claude/`:
there it would load into every chat.

**Hooks:** `.claude/settings.json` blocks hand-edits to `catalog.json` (`scripts/hooks/protect-catalog.mjs`). The
plugin adds one SessionStart reminder to search before hand-rolling (`scripts/hooks/gear-hint.mjs`).

## The ONE rule that prevents 90% of mistakes

**Two different things live in this repo. Never confuse them.**

| | Armory's OWN harness (install it to use Armory) | The catalog (what Armory aggregates) |
|---|---|---|
| Paths | `armory-mcp/` · `armory-skill/` · `cli/` · `skills/armory-*` · `.claude/agents/armory-*` · `.claude-plugin/` etc. | `mcps/ skills/ subagents/ workflows/ hooks/ claudemd-rules/ clis-tools/ evals/ observability/ infrastructure/ memory/ identity/` + `brain/` + `catalog.json` |
| What | one MCP server (`armory-mcp`), one command line (`armory`), four skills (`armory` and three `armory-*`) and two sub-agents (`armory-*`) | **63,000+** components from many sources |
| Edit by hand? | yes (it's our code) | **only `brain/` pages** — the rest is generated/aggregated |

`armory-mcp/` (our one server) ≠ `brain/components/mcps/` (the tens of thousands we catalog). `armory-skill/` and
`skills/armory-*` (our four skills) ≠ the rest of `skills/` (what we catalog).

Neither of the two: `ingest/ incoming/ repos/ .github/workflows/autolab.yml dsip.json` build the catalog, `web/` is the site
(armory-murex.vercel.app), and `docs/` and `scripts/` serve both.

## Hard rules (non-negotiable)

1. **Never hand-edit `catalog.json`.** It is generated by `pnpm catalog` (`ingest/catalog.mjs`). Edit the
   source in `brain/` (the Obsidian metadata graph — the source of truth), then regenerate.
2. **Additive only.** New components enter through the pipeline, never by deleting/overwriting existing ones.
   Provenance (`source_repo`, `license`, `stars`, `verified_at`) and `related:` links must be preserved.
3. **Every candidate passes the Hamel test-gate before it enters** (`ingest/test-gate.mjs`) — functional +
   behavioral, though up to 2% of a batch may fail that half. It never opens the source, so a listed skill can still be stale or gone.
4. **No single source is special.** Anything under the catalog folders or `brain/` is aggregated from many
   upstreams; don't privilege one.

## Setup & commands

```bash
pnpm install              # Node >=18, pnpm@9 (see package.json)
pnpm catalog              # regenerate catalog.json from brain/ (ingest/catalog.mjs)
pnpm validate             # schema + integrity checks (ingest/validate.mjs)
pnpm build                # pnpm catalog && pnpm -r build (workspaces, incl. web/)
pnpm test                 # the zero-dependency unit, contract and integration tests (node:test)
pnpm eval                 # schema validate + the Hamel test-gate + the catalog lint
pnpm -C cli test          # the CLI's own tests; those of sandbox-run need python3 3.11 or newer
node ingest/test-gate.mjs # Hamel gate: blocks any functional failure, and behavioral ones above 2%
node scripts/lint-catalog.mjs          # one row per repository, labels on their lists, one timestamp
git config core.hooksPath .githooks    # once per clone: the lint runs before a commit that can change it
```

The ingest machinery lives in `ingest/` (crawlers, promote, catalog, validate, test-gate, surface);
`incoming/` is **ephemeral** staging (gitignored); `repos/watchlist.json` is the source-repo watchlist;
`autolab.yml` is the nightly remote cron that self-evolves the registry (Darwin [DSIP](./dsip.json)
Performance-Novelty selection — no laptop needed).

## How to add a component (the additive path)

1. Add/curate its detail page under `brain/components/<type>/<slug>.md` (frontmatter + `[[wikilinks]]`).
2. Add nothing to the root folders: step 4 writes the cards there, and `armory install` fetches skills, hooks and the like from their source.
3. Run `node ingest/test-gate.mjs brain/components/<type>/<slug>.md` → must pass (functional + behavioral). Without the path it passes with up to 2% of the catalog failing.
4. `pnpm catalog` regenerates the index, and `node ingest/surface.mjs --apply` writes its new time into the folder
   pages. Skip the second and the lint fails in the commit hook, in `pnpm eval` and in CI.
5. `pnpm validate`, then commit all of it.

## Conventions

- TypeScript/Node, `pnpm@9` workspaces, ESM (`.mjs` for ingest scripts). MIT licensed.
- Conventional commits. Keep changes surgical; match existing style. End every commit message with one line that says how you tried the change: `Verified: <what you ran> -> <what it showed>`, or `Verified: none, <why>`.
- Generated folder READMEs come from `ingest/surface.mjs` — regenerate, don't hand-tweak.
