// Client-safe mirror of the CLI's install model (cli/src/targets.ts +
// install.ts). The CLI does the real fetch-and-place; here we DERIVE the exact
// command + the raw config/snippet it writes, from catalog fields ONLY. No
// node:fs, no network. LAYOUTS is kept identical to cli/src/targets.ts.
import type { Component, ComponentType } from "./types";

// The six target harnesses the UI offers. The first five are CLI-native (they
// appear in cli_compat and the CLI installs to them directly). Hermes is offered
// as a universal target — markdown components drop into its convention dir.
export const HARNESSES = [
  "claude",
  "cursor",
  "codex",
  "opencode",
  "gemini",
  "hermes",
] as const;
export type Harness = (typeof HARNESSES)[number];

export const HARNESS_LABEL: Record<Harness, string> = {
  claude: "Claude Code",
  cursor: "Cursor",
  codex: "Codex",
  opencode: "OpenCode",
  gemini: "Gemini",
  hermes: "Hermes",
};

// The five CLI-native harnesses the `armory` CLI installs to directly. Hermes is
// supported by the UI as a universal drop target but is not a CLI `--cli` value.
export const CLI_NATIVE: ReadonlySet<Harness> = new Set([
  "claude",
  "cursor",
  "codex",
  "opencode",
  "gemini",
]);

interface DirSpec {
  dir: string;
  ext: string;
}

interface McpSpec {
  file: string;
  key: string;
  format: "json" | "toml";
}

interface HarnessLayout {
  base: string;
  mcp: McpSpec;
  skills: DirSpec | null;
  subagents: DirSpec | null;
  "claudemd-rules": DirSpec | null;
  workflows: DirSpec | null;
  hooks: DirSpec | null;
}

// IDENTICAL to cli/src/targets.ts LAYOUTS, plus a Hermes row (generic .hermes/
// convention — Claude-compatible markdown layout, JSON mcp config).
const md = (dir: string, ext = ".md"): DirSpec => ({ dir, ext });
const jsonMcp = (file: string, key = "mcpServers"): McpSpec => ({ file, key, format: "json" });

export const LAYOUTS: Record<Harness, HarnessLayout> = {
  claude: {
    base: ".claude",
    mcp: jsonMcp(".mcp.json"),
    skills: md(".claude/skills", ""),
    subagents: md(".claude/agents"),
    "claudemd-rules": md(".claude/rules"),
    workflows: md(".claude/commands"),
    hooks: md(".claude/hooks", ""),
  },
  cursor: {
    base: ".cursor",
    mcp: jsonMcp(".cursor/mcp.json"),
    skills: md(".cursor/skills", ""),
    subagents: md(".cursor/agents"),
    "claudemd-rules": md(".cursor/rules", ".mdc"),
    workflows: md(".cursor/commands"),
    hooks: md(".cursor/hooks", ""),
  },
  codex: {
    base: ".codex",
    mcp: { file: ".codex/config.toml", key: "mcp_servers", format: "toml" },
    skills: md(".codex/skills", ""),
    subagents: md(".codex/agents"),
    "claudemd-rules": md(".codex/rules"),
    workflows: md(".codex/prompts"),
    hooks: md(".codex/hooks", ""),
  },
  opencode: {
    base: ".opencode",
    mcp: jsonMcp("opencode.json", "mcp"),
    skills: md(".opencode/skills", ""),
    subagents: md(".opencode/agent"),
    "claudemd-rules": md(".opencode/rules"),
    workflows: md(".opencode/command"),
    hooks: md(".opencode/hooks", ""),
  },
  gemini: {
    base: ".gemini",
    mcp: jsonMcp(".gemini/settings.json"),
    skills: md(".gemini/skills", ""),
    subagents: md(".gemini/agents"),
    "claudemd-rules": md(".gemini/rules"),
    workflows: md(".gemini/commands"),
    hooks: md(".gemini/hooks", ""),
  },
  hermes: {
    base: ".hermes",
    mcp: jsonMcp(".hermes/mcp.json"),
    skills: md(".hermes/skills", ""),
    subagents: md(".hermes/agents"),
    "claudemd-rules": md(".hermes/rules"),
    workflows: md(".hermes/commands"),
    hooks: md(".hermes/hooks", ""),
  },
};

// --- run-command derivation (client-safe port of fetch.ts parseRunCommand) ----

export interface RunCommand {
  command: string;
  args: string[];
}

const LAUNCHERS = [
  "npx",
  "uvx",
  "uv",
  "docker",
  "bunx",
  "pnpm",
  "deno",
  "node",
  "python",
  "python3",
];

// node, python and uv are also ordinary words ("executes python code"), and nothing checks a local command
// after this, so one counts only when what follows starts something: a flag, a path or a script file.
const STARTS_LOCAL = /^--?\w|^(?:~|\.{1,2})?\/|\.(?:[cm]?[jt]s|pyz?)$/i;
const startsLocal = (command: string, first: string): boolean =>
  STARTS_LOCAL.test(first) || (command === "uv" && (first === "run" || first === "tool"));

// A line that prepares Python (`python -m pip install …`, `python3 -m venv .venv`) does not start the server.
const SETS_UP = /^-m (?:pip|pipx|venv|virtualenv|ensurepip)(?: |$)/;

// Scan free text (a description) for the first plausible MCP run-command, the
// same heuristic the CLI uses. Many migrated MCP descriptions embed
// `Install: \`npx -y <pkg>\``, so we can surface the real command client-side.
export function parseRunCommand(text: string): RunCommand | null {
  for (const raw of text.split(/\r?\n/)) {
    const line = raw.replace(/`/g, "").replace(/^\s*\$\s*/, "").trim();
    const tokens = line.split(/\s+/).filter(Boolean);
    const startIdx = tokens.findIndex((t) => LAUNCHERS.includes(t));
    if (startIdx === -1) continue;
    const slice = tokens
      .slice(startIdx)
      .filter((t) => t !== "&&" && !t.startsWith("#"))
      .map((t) => t.replace(/^["'`]+/, "").replace(/["'`.,;)]+$/, ""));
    const command = slice[0];
    const args = slice.slice(1).filter((a) => a.length > 0 && !a.includes("&&"));
    if (args.length === 0 && command !== "docker") continue;
    if (SETS_UP.test(args.join(" "))) continue;
    if (!DOWNLOADING.has(command) && !startsLocal(command, args[0])) continue;
    // Nothing trims a local command later, so when the note quotes it, only the quoted part counts, not the sentence.
    const quoted = DOWNLOADING.has(command)
      ? null
      : [...raw.matchAll(/`([^`]+)`/g)].map((m) => parseRunCommand(m[1])).find((r) => r?.command === command);
    return quoted ?? { command, args };
  }
  return null;
}

// Launchers that download code by name from a public registry. A command that uses one is shown only
// after the server has checked the registry (src/lib/run-check.ts): the package must be published from
// the component's own repository. The name is never guessed. Guessing it from the repository's name
// showed `npx -y github-mcp-server` for github/github-mcp-server, which is another publisher's package.
export const DOWNLOADING = new Set(["npx", "uvx", "bunx", "pnpm", "deno", "docker"]);

// The run-command a component's own description names, when it runs local files only. Anything that
// downloads needs the server's check, so the client never shows one on its own.
export function deriveRunCommand(component: Component): RunCommand | null {
  const fromDesc = parseRunCommand(component.description);
  return fromDesc && !DOWNLOADING.has(fromDesc.command) ? fromDesc : null;
}

// --- snippet rendering --------------------------------------------------------

export interface InstallSnippet {
  command: string; // the shell command the user runs (the headline)
  file: string; // the file the install touches, relative to project root
  verb: string; // short label for what `command` does ("merges into", "writes")
  config: string | null; // raw config/snippet written (JSON/TOML/path note) or null
  configLang: "json" | "toml" | "text" | null;
  // True when the run-command could not be derived (manual setup needed).
  manual: boolean;
}

// The `armory install` invocation. CLI-native harnesses get a `--cli` flag; the
// universal Hermes target is shown with `--to .hermes` so the command is real.
export function installCommand(name: string, harness: Harness): string {
  if (CLI_NATIVE.has(harness)) return `armory install ${name} --cli ${harness}`;
  return `armory install ${name} --to .`; // Hermes: dropped via --to root, lands in .hermes/
}

// Render the MCP server-config block exactly as mergeMcpServer would write it. `checked` is the
// server's answer (src/lib/run-check.ts); without one, only a command that runs local files is used.
function mcpConfig(
  component: Component,
  layout: HarnessLayout,
  checked: RunCommand | null | undefined,
): { config: string | null; lang: "json" | "toml"; manual: boolean } {
  const run = checked === undefined ? deriveRunCommand(component) : checked;
  if (!run) return { config: null, lang: layout.mcp.format, manual: true };

  if (layout.mcp.format === "toml") {
    const args = run.args.map((a) => JSON.stringify(a)).join(", ");
    const block = `[${layout.mcp.key}.${component.name}]\ncommand = ${JSON.stringify(
      run.command,
    )}\nargs = [${args}]`;
    return { config: block, lang: "toml", manual: false };
  }

  const json = {
    [layout.mcp.key]: {
      // OpenCode (the only layout keyed "mcp") takes a typed entry with the command and its args in one array.
      [component.name]:
        layout.mcp.key === "mcp"
          ? { type: "local", command: [run.command, ...run.args] }
          : { command: run.command, args: run.args },
    },
  };
  return { config: JSON.stringify(json, null, 2), lang: "json", manual: false };
}

// Build the full install snippet for one component × harness. Pure — deterministic
// from catalog fields. Mirrors the switch in runInstall(). `run` is the server-checked
// command for an MCP (null = none to show); omitted, only a local-files command is used.
export function buildSnippet(component: Component, harness: Harness, run?: RunCommand | null): InstallSnippet {
  const layout = LAYOUTS[harness];
  const command = installCommand(component.name, harness);
  const type = component.type as ComponentType;

  if (type === "mcps") {
    const { config, lang, manual } = mcpConfig(component, layout, run);
    return {
      command,
      file: layout.mcp.file,
      verb: manual ? "configure manually in" : "merges a server entry into",
      config,
      configLang: lang,
      manual,
    };
  }

  // File-based types: skills (dir), subagents/rules/workflows (single file),
  // hooks (file + settings registration).
  const fileSpec =
    type === "skills" ? layout.skills
    : type === "subagents" ? layout.subagents
    : type === "claudemd-rules" ? layout["claudemd-rules"]
    : type === "workflows" ? layout.workflows
    : type === "hooks" ? layout.hooks
    : null;

  if (fileSpec) {
    // A hook keeps its source file's name (installHook in cli/src/install.ts). A row that points at a whole
    // repository does not carry that name here, so only the folder is shown.
    const hookFile = /github\.com\/[^/]+\/[^/]+\/blob\/[^/]+\/([^#?]+)/i.exec(component.source_url)?.[1].split("/").pop();
    const dest =
      type === "skills"
        ? `${fileSpec.dir}/${component.name}/SKILL.md`
        : type === "hooks"
        ? `${fileSpec.dir}/${hookFile ?? ""}`
        : `${fileSpec.dir}/${component.name}${fileSpec.ext}`;
    const note =
      type === "hooks"
        ? `# fetches the hook script into:\n${dest}\n# then register it in your settings.json "hooks" block.`
        : `# fetches the source and writes it to:\n${dest}`;
    return {
      command,
      file: dest,
      verb: type === "skills" ? "writes the skill into" : "writes the file to",
      config: note,
      configLang: "text",
      manual: false,
    };
  }

  // Types with no install mechanism (identity, memory, clis-tools, evals,
  // observability, infrastructure): print-only, like installPrintOnly.
  return {
    command,
    file: layout.base,
    verb: "installs via its own command, see the source",
    config: component.source_url
      ? `# no auto-install for ${type} components.\n# follow the setup at:\n${component.source_url}`
      : null,
    configLang: "text",
    manual: true,
  };
}

// A follow-up note for the active harness, mirroring the CLI's followUp[].
export function followUpNote(component: Component, harness: Harness): string | null {
  if (component.type === "mcps")
    return `Restart ${HARNESS_LABEL[harness]} to load the MCP server.`;
  if (component.type === "hooks")
    return "Add the hook entry to settings.json, then restart the harness.";
  return null;
}
