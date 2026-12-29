# armory

The command line for [Armory](https://armory-murex.vercel.app), a ranked catalog of open-source parts for
coding agents: MCP servers, skills, sub-agents, rules, hooks, CLIs and more. Every ranked row carries one
0 to 100 score built from public evidence: tests, practitioner mentions, GitHub stars and forks, and
registry installs. How the score works: <https://armory-murex.vercel.app/formula>.

## Commands

```bash
armory search "browser automation"          # find components by what they do
armory rank --component mcp --limit 10      # the top of one shelf, by score
armory get github-mcp                       # one component in full
armory install github-mcp --cli claude      # place it in this project's harness
armory install github-mcp --dry-run         # show what would be written, write nothing
armory init --claude                        # wire the Armory MCP server into this harness
armory list                                 # what the catalog holds, by type
armory submit --file ./my-component.md      # propose a component
armory sandbox-run github-mcp               # vet its source inside an E2B sandbox (needs E2B_API_KEY)
armory memory-search "test-gate"            # search Armory's own memory files (BM25)
armory runs                                 # the audit trail of install, submit and sandbox-run
```

`--cli` takes `claude`, `cursor`, `codex`, `opencode` or `gemini`. Without it, the harness is detected
from the project folder.

## What `armory install` places

It places a file only where there is one to place:

- an MCP server entry, when the component names a command whose package is published from its own
  repository
- a skill folder
- one sub-agent, rule, command or hook file

When GitHub names the commit, a skill's files, or that one file, are all fetched from it. The install prints
that commit, so you can review what changed before you take a newer one. It prints none when it kept a file
that was already there; `--force` replaces those.

For anything else it says "Not installed", why, and where the source is, and exits 1. A memory system
or a CLI installs with its own tool.

## When several components share a name

A name can belong to components of several types. `get`, `install` and `sandbox-run` then take the one with the
most stars. They say so and name the others with their repositories. Put the type before the name to choose:
`armory install skills/playwright`.

## What `armory sandbox-run` reads

It reads every package in the component's repository, at the branch the listing links to. It lists the code there
that npm, pnpm, Yarn, pip or Cargo would run on install, and runs none of it.

"No install-time code found" speaks only for what it read. It does not read the packages the component depends
on, its git submodules, or its Makefile, Dockerfile and shell scripts. The package that npm, PyPI or ghcr.io serves
under its name can also differ from the repository. The report repeats this under every verdict.

## Running it

Not yet on npm. From a clone of the repository:

```bash
cd cli && pnpm install && pnpm build
node dist/index.js search "browser automation"
```

Or install it without a clone: `npm pack` in `cli/` packs the ranking engine and the catalog with it, and
`npm install -g namanparikh-armory-*.tgz` puts `armory` on your PATH.

From a clone it reads `catalog.json` from the repository root; installed, it reads the catalog packed with it
(as of the pack) and fetches a component's full note from the public repository. Set `ENGRAM_ROOT` to use a
catalog in another folder. `armory init` writes the installed `armory-mcp` command when it is on your PATH, and
`npx -y armory-mcp` once that package is on npm.

## License

MIT, like the repository. See [LICENSE](./LICENSE).
