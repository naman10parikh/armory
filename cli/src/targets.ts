// Per-CLI target model for `armory install`. Each supported coding harness
// (Claude Code, Cursor, Codex, OpenCode, Gemini CLI) lays its components out in
// a different place. This module is the single source of truth for "where does
// a component of type X go for CLI Y", plus cwd auto-detection and the MCP
// config merge (the one install path that edits JSON instead of dropping files).
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { homedir } from "node:os";

export const CLIS = ["claude", "cursor", "codex", "opencode", "gemini"] as const;
export type Cli = (typeof CLIS)[number];

export function isCli(value: string): value is Cli {
  return (CLIS as readonly string[]).includes(value);
}

// File-based component types share one shape: a directory under the CLI's base
// dir and a file extension. `null` means "this CLI has no home for this type".
export interface DirSpec {
  dir: string;
  ext: string;
}

// MCP config is special — it merges into a JSON/TOML file under a top-level key.
export interface McpSpec {
  // Path relative to the target base dir, OR absolute (~ expanded) for global.
  file: string;
  // Top-level object key that holds the server map.
  key: string;
  format: "json" | "toml";
}

export interface CliLayout {
  // Base directory that holds the CLI's component folders (e.g. ".claude").
  base: string;
  mcp: McpSpec;
  skills: DirSpec | null;
  subagents: DirSpec | null;
  "claudemd-rules": DirSpec | null;
  workflows: DirSpec | null;
  hooks: DirSpec | null;
}

// The type×CLI matrix. Paths are relative to the install root (cwd or --to).
// Cursor uses `.mdc` for rules; Claude/Codex/OpenCode/Gemini use plain `.md`.
export const LAYOUTS: Record<Cli, CliLayout> = {
  claude: {
    base: ".claude",
    mcp: { file: ".mcp.json", key: "mcpServers", format: "json" },
    skills: { dir: ".claude/skills", ext: "" },
    subagents: { dir: ".claude/agents", ext: ".md" },
    "claudemd-rules": { dir: ".claude/rules", ext: ".md" },
    workflows: { dir: ".claude/commands", ext: ".md" },
    hooks: { dir: ".claude/hooks", ext: "" },
  },
  cursor: {
    base: ".cursor",
    mcp: { file: ".cursor/mcp.json", key: "mcpServers", format: "json" },
    skills: { dir: ".cursor/skills", ext: "" },
    subagents: { dir: ".cursor/agents", ext: ".md" },
    "claudemd-rules": { dir: ".cursor/rules", ext: ".mdc" },
    workflows: { dir: ".cursor/commands", ext: ".md" },
    hooks: { dir: ".cursor/hooks", ext: "" },
  },
  codex: {
    base: ".codex",
    mcp: { file: ".codex/config.toml", key: "mcp_servers", format: "toml" },
    skills: { dir: ".codex/skills", ext: "" },
    subagents: null, // .codex/agents takes TOML files only, and a component is Markdown
    "claudemd-rules": { dir: ".codex/rules", ext: ".md" },
    workflows: { dir: ".codex/prompts", ext: ".md" },
    hooks: { dir: ".codex/hooks", ext: "" },
  },
  opencode: {
    base: ".opencode",
    mcp: { file: "opencode.json", key: "mcp", format: "json" },
    skills: { dir: ".opencode/skills", ext: "" },
    subagents: { dir: ".opencode/agent", ext: ".md" },
    "claudemd-rules": { dir: ".opencode/rules", ext: ".md" },
    workflows: { dir: ".opencode/command", ext: ".md" },
    hooks: { dir: ".opencode/hooks", ext: "" },
  },
  gemini: {
    base: ".gemini",
    mcp: { file: ".gemini/settings.json", key: "mcpServers", format: "json" },
    skills: { dir: ".gemini/skills", ext: "" },
    subagents: { dir: ".gemini/agents", ext: ".md" },
    "claudemd-rules": { dir: ".gemini/rules", ext: ".md" },
    workflows: null, // .gemini/commands takes TOML files only, and a component is Markdown
    hooks: { dir: ".gemini/hooks", ext: "" },
  },
};

// Auto-detect the target CLI by scanning the install root for a CLI's base dir.
// Order is deterministic; Claude wins ties. Returns null if nothing is found
// (callers then default to claude).
export function detectCli(root: string): Cli | null {
  for (const cli of CLIS) {
    if (existsSync(join(root, LAYOUTS[cli].base))) return cli;
  }
  return null;
}

function expandHome(p: string): string {
  return p.startsWith("~") ? join(homedir(), p.slice(1)) : p;
}

// Resolve an MCP config path: absolute/`~` paths are used as-is, otherwise it
// joins under the install root.
export function resolveMcpPath(root: string, spec: McpSpec): string {
  const f = expandHome(spec.file);
  return f.startsWith("/") ? f : join(root, f);
}

export interface McpServerEntry {
  command: string;
  args: string[];
  // env is optional; only written when the source declares one.
  env?: Record<string, string>;
}

export interface McpMergeResult {
  file: string;
  created: boolean;
  alreadyPresent: boolean;
}

// Minimal TOML emitter for the codex `[mcp_servers.<name>]` table shape. We only
// emit the keys we control (command, args, env) so a hand-rolled writer is safe.
function serverToToml(name: string, key: string, entry: McpServerEntry): string {
  const lines = [`[${key}.${name}]`, `command = ${JSON.stringify(entry.command)}`];
  lines.push(`args = [${entry.args.map((a) => JSON.stringify(a)).join(", ")}]`);
  if (entry.env && Object.keys(entry.env).length > 0) {
    const env = Object.entries(entry.env)
      .map(([k, v]) => `${JSON.stringify(k)} = ${JSON.stringify(v)}`)
      .join(", ");
    lines.push(`env = { ${env} }`);
  }
  return `${lines.join("\n")}\n`;
}

// A table header in its plain spelling: `[ mcp_servers."x" ]` and `[mcp_servers.x]` name the same table.
// A quoted name with a dot or a space keeps its quotes: `"x.y"` is another server, not a sub-table of x.
const tomlHead = (line: string): string =>
  line.trim().replace(/(["'])([\w-]+)\1/g, "$2").replace(/\s*([[\].])\s*/g, "$1");

// Which lines sit inside a """text""" or a '''text'''. Such a line can read like a header, and it is only text.
function insideText(lines: string[]): boolean[] {
  let open = "";
  return lines.map((line) => {
    const inside = open !== "";
    if (inside || !line.trim().startsWith("#")) {
      for (const [quote] of line.matchAll(/"""|'''/g)) open = open === "" ? quote : quote === open ? "" : open;
    }
    return inside;
  });
}

// How a TOML config holds a server: as a table of its own (`[mcp_servers.x]`); as a "key", `x = { … }` or
// `x.command = …` under `[mcp_servers]`; or "closed", every server in one `mcp_servers = { … }`. A new
// `[mcp_servers.x]` beside either of the last two makes the whole file unreadable, so Codex would not start.
function tomlServer(text: string, key: string, name: string): "table" | "key" | "closed" | null {
  const lines = text.split("\n");
  const inText = insideText(lines);
  let parent: string | null = ""; // what a key of the open table is a key of; null for a table of no interest
  for (const [i, line] of lines.entries()) {
    if (inText[i]) continue;
    const head = tomlHead(line);
    if (head.startsWith(`[${key}.${name}]`)) return "table";
    if (head.startsWith("[")) parent = head.startsWith(`[${key}]`) ? `${key}.` : null;
    const set = parent === null ? undefined : /^([^=[#]+?)\s*=/.exec(head)?.[1];
    if (set === undefined) continue;
    if (`${parent}${set}.`.startsWith(`${key}.${name}.`)) return "key";
    if (`${parent}${set}` === key) return "closed";
  }
  return null;
}

// Drop one TOML table and its sub-tables, keeping every other line, comments included.
function withoutTomlTable(text: string, table: string): string {
  const lines = text.split("\n");
  const inText = insideText(lines);
  let inside = false;
  return lines
    .filter((line, i) => {
      const t = line.trim();
      if (t.startsWith("[") && !inText[i]) inside = tomlHead(t).startsWith(`[${table}]`) || tomlHead(t).startsWith(`[${table}.`);
      return !inside || (!inText[i] && (t === "" || t.startsWith("#")));
    })
    .join("\n");
}

const isObject = (v: unknown): v is Record<string, unknown> => typeof v === "object" && v !== null && !Array.isArray(v);

// Merge one MCP server entry into the target CLI's config WITHOUT clobbering
// other servers. JSON configs are parsed-merged-rewritten; the TOML (codex)
// path appends a table when absent. `force` overwrites an existing same-name
// entry; otherwise it is left untouched and `alreadyPresent` is reported.
export function mergeMcpServer(
  filePath: string,
  spec: McpSpec,
  name: string,
  entry: McpServerEntry,
  force: boolean,
  dryRun: boolean,
): McpMergeResult {
  const created = !existsSync(filePath);

  if (spec.format === "toml") {
    const existing = created ? "" : readFileSync(filePath, "utf8");
    const held = tomlServer(existing, spec.key, name);
    if (held === "closed" || (held === "key" && force)) {
      throw new Error(`existing ${filePath} writes ${held === "key" ? name : spec.key} without a table of its own: write each server as [${spec.key}.<name>], then run again`);
    }
    if (held !== null && !force) {
      return { file: filePath, created: false, alreadyPresent: true };
    }
    if (!dryRun) {
      mkdirSync(dirname(filePath), { recursive: true });
      const block = serverToToml(name, spec.key, entry);
      // TOML allows a table once: when forcing, the old one goes before the fresh one is appended.
      const rest = held === "table" ? withoutTomlTable(existing, `${spec.key}.${name}`) : existing;
      const next = rest.trim().length > 0 ? `${rest.trimEnd()}\n\n${block}` : block;
      writeFileSync(filePath, next, "utf8");
    }
    return { file: filePath, created, alreadyPresent: false };
  }

  // JSON path (claude / cursor / opencode / gemini).
  let config: unknown = {};
  if (!created) {
    const raw = readFileSync(filePath, "utf8").trim();
    if (raw.length > 0) {
      try {
        config = JSON.parse(raw) as unknown;
      } catch (err) {
        throw new Error(`existing ${filePath} is not valid JSON: ${(err as Error).message}`);
      }
    }
  }
  const servers = isObject(config) ? (config[spec.key] ?? {}) : null;
  // A list or a word has no place for a named server: the write would lose it and still report it merged.
  if (!isObject(config) || !isObject(servers)) {
    throw new Error(`existing ${filePath} has no object at "${spec.key}" to hold a server: write it as {}, then run again`);
  }
  // hasOwn, because every object answers to "constructor", and a component can have that name.
  if (Object.hasOwn(servers, name) && !force) {
    return { file: filePath, created: false, alreadyPresent: true };
  }
  // OpenCode (the only layout keyed "mcp") takes a typed entry with the command and its args in one array.
  servers[name] =
    spec.key === "mcp"
      ? { type: "local", command: [entry.command, ...entry.args], ...(entry.env ? { environment: entry.env } : {}) }
      : entry;
  config[spec.key] = servers;
  if (!dryRun) {
    mkdirSync(dirname(filePath), { recursive: true });
    writeFileSync(filePath, `${JSON.stringify(config, null, 2)}\n`, "utf8");
  }
  return { file: filePath, created, alreadyPresent: false };
}
