// Validate a submitted component's frontmatter and write it into incoming/.
// Same contract as the CLI (CONTRIBUTING.md REQUIRED fields), here taking raw
// markdown text rather than a file path (the MCP tool receives the body).
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { resolveRoot } from "./catalog.js";

const TYPES = [
  "mcps", "skills", "hooks", "subagents", "identity", "memory",
  "claudemd-rules", "clis-tools", "evals", "observability",
  "infrastructure", "workflows",
];

const REQUIRED = ["name", "type", "description", "source_url", "license"] as const;

export interface SubmitResult {
  ok: boolean;
  errors: string[];
  name: string;
  dest: string;
}

function frontmatterFields(raw: string): Record<string, string> {
  const m = raw.match(/^---\r?\n([\s\S]*?)\r?\n---/);
  if (!m) return {};
  const fields: Record<string, string> = {};
  for (const line of m[1].split(/\r?\n/)) {
    const kv = line.match(/^([A-Za-z0-9_]+):\s*(.*)$/);
    if (kv) fields[kv[1]] = kv[2].trim();
  }
  return fields;
}

export function validateMarkdown(markdown: string): SubmitResult {
  const fields = frontmatterFields(markdown);
  const errors: string[] = [];

  if (!markdown.trimStart().startsWith("---")) {
    errors.push("markdown must start with YAML frontmatter (---).");
  }
  for (const key of REQUIRED) {
    const val = fields[key];
    if (val === undefined) errors.push(`missing required field: ${key}`);
    else if (val === '""' || val === "''" || (val === "" && key !== "description")) errors.push(`field "${key}" is empty.`);
  }

  const name = (fields.name ?? "").replace(/^["']|["']$/g, "");
  const type = (fields.type ?? "").replace(/^["']|["']$/g, "");
  if (name && !/^[a-z0-9][a-z0-9-]*$/.test(name)) {
    errors.push(`name "${name}" must be kebab-case (a-z, 0-9, hyphen).`);
  }
  if (type && !TYPES.includes(type)) {
    errors.push(`type "${type}" is not one of the 12 categories.`);
  }

  return { ok: errors.length === 0, errors, name, dest: "" };
}

// Validate then persist into incoming/<name>.md.
export function submitMarkdown(markdown: string): SubmitResult {
  const result = validateMarkdown(markdown);
  if (!result.ok) return result;
  // Outside a clone the root is the installed package's own folder; a file written there reaches no one.
  if (!existsSync(join(resolveRoot(), "brain"))) {
    return { ...result, ok: false, errors: ["submit adds the file to incoming/ in a clone of the Armory repository, for a pull request: run it from a clone (git clone https://github.com/naman10parikh/armory)."] };
  }
  const incoming = join(resolveRoot(), "incoming");
  if (!existsSync(incoming)) mkdirSync(incoming, { recursive: true });
  const dest = join(incoming, `${result.name}.md`);
  // A name is unique only within its type, so a waiting file with this name can be another component. A new
  // version of the same one (same type and source) still replaces it.
  if (existsSync(dest)) {
    const waiting = frontmatterFields(readFileSync(dest, "utf8"));
    const sent = frontmatterFields(markdown);
    const bare = (v = ""): string => v.replace(/^["']|["']$/g, "");
    if (["type", "source_url"].some((k) => bare(waiting[k]) !== bare(sent[k]))) {
      return { ...result, ok: false, errors: [`another component named "${result.name}" is already waiting at ${dest}; submit this one after it is promoted.`] };
    }
  }
  writeFileSync(dest, markdown.endsWith("\n") ? markdown : `${markdown}\n`);
  return { ...result, dest };
}
