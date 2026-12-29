// `armory install <name>` — fetch a harness component and install it into the
// coding harness the user is in (Claude Code, Cursor, Codex, OpenCode, Gemini).
// This is the package-manager-for-agent-harnesses core: one handler per
// component type, routed through the per-CLI path map in targets.ts.
import { existsSync, mkdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import {
  loadCatalog,
  readComponentBody,
  extractInstallSnippet,
  type Component,
} from "./catalog.js";
import {
  LAYOUTS,
  detectCli,
  resolveMcpPath,
  mergeMcpServer,
  isCli,
  type Cli,
  type DirSpec,
} from "./targets.js";
import {
  parseGitHubUrl,
  fetchFile,
  fetchBytes,
  listDir,
  fetchNpmName,
  commitOf,
  parseRunCommand,
  DOWNLOADING,
  packageOf,
  checkPackage,
  plainRun,
  type RepoRef,
  type DirEntry,
} from "./fetch.js";

export interface InstallOptions {
  cli?: string;
  to?: string;
  force: boolean;
  dryRun: boolean;
}

export interface InstallStep {
  action: "wrote-file" | "merged-mcp" | "skipped" | "print";
  detail: string;
}

export interface InstallReport {
  component: Component;
  cli: Cli;
  root: string;
  steps: InstallStep[];
  followUp: string[];
}

// Every component with this exact name, and none with another: the best match for a mistyped name is a stranger's
// component. `armory install playwrigth-mcp` took mcp-deploy-mcp, as any name with the word "mcp" in it took some server.
// Two shelves can hold the same name: a project and someone's wrapper of it. The one more people use comes first,
// so `armory install mempalace` means MemPalace, never a bridge to it (CP143). A shelf holds a name once, so
// `<type>/<name>` is always one component.
export function componentsNamed(name: string): Component[] {
  const asked = name.trim();
  return loadCatalog()
    .components.filter((e) => e.name === asked || `${e.type}/${e.name}` === asked)
    .sort((a, b) => (b.stars ?? 0) - (a.stars ?? 0));
}

/** What to say when others have the taken component's name: whose it is, and how to get each of the others. */
export function sharedName([taken, ...others]: Component[], command: string): string[] {
  if (others.length === 0) return [];
  const owner = (c: Component): string => c.source_repo || c.source_url;
  const choices = others.map((c) => `\`armory ${command} ${c.type}/${c.name}\` (${owner(c)})`).join(", ");
  return [`${taken.name} is the name of ${others.length + 1} components. This is ${taken.type}/${taken.name} (${owner(taken)}): no other has more stars. For another: ${choices}.`];
}

// Pick the target CLI: explicit --cli wins, else auto-detect from the root,
// else default to claude.
function chooseCli(root: string, requested?: string): Cli {
  if (requested) {
    if (!isCli(requested)) {
      throw new Error(`unknown --cli "${requested}" (expected claude|cursor|codex|opencode|gemini).`);
    }
    return requested;
  }
  return detectCli(root) ?? "claude";
}

// Write a single fetched file into a typed component dir, honouring force.
function writeComponentFile(
  root: string,
  spec: DirSpec,
  fileName: string,
  content: string | Buffer,
  force: boolean,
  dryRun: boolean,
): InstallStep {
  const dir = join(root, spec.dir);
  const dest = join(dir, fileName);
  if (existsSync(dest) && !force) {
    return { action: "skipped", detail: `${dest} (exists — use --force to overwrite)` };
  }
  if (!dryRun) {
    mkdirSync(dir, { recursive: true });
    writeFileSync(dest, content, "utf8");
  }
  return { action: "wrote-file", detail: dest };
}

// --- per-type handlers ------------------------------------------------------

// Nothing to install: say so, why, and where to set it up instead (CP143). The report then reads
// "Not installed" and the command exits non-zero, rather than claiming an install that did not happen.
function notInstalled(report: InstallReport, why: string): void {
  report.steps.push({
    action: "print",
    detail: `Not installed: ${report.component.name} ${why}. Set it up from the source instead:\n${report.component.source_url}`,
  });
}

// A row that points at a whole repository can name the file or folder to install in its note: a link
// into the same repository in its "How to install" section.
function namedArtifact(body: string, ref: RepoRef): RepoRef | null {
  const re = /https:\/\/github\.com\/([^/\s]+)\/([^/\s]+)\/(blob|tree)\/([^/\s]+)\/([^\s)`'"]+)/gi;
  for (const m of extractInstallSnippet(body).matchAll(re)) {
    if (m[1].toLowerCase() !== ref.owner.toLowerCase() || m[2].toLowerCase() !== ref.repo.toLowerCase()) continue;
    return { ...ref, ref: m[4], path: m[5].replace(/[#?].*$/, "").replace(/[.,;:]+$/, ""), isFile: m[3].toLowerCase() === "blob" };
  }
  return null;
}

const FILE_TYPES = ["skills", "subagents", "claudemd-rules", "workflows", "hooks"];

// The component's note, or "" when it cannot be read (the catalog may be ahead of brain/).
function noteOf(component: Component): string {
  try {
    return readComponentBody(component);
  } catch {
    return "";
  }
}

/**
 * The repository, branch and path a component's files come from, or null without a GitHub source. `sandbox-run` looks
 * at this same place (sandbox.ts), so what it reads is what installs, except for an MCP server: that starts a package
 * from npm, PyPI or ghcr.io (installMcp), which can differ from its repository.
 */
export function sourceOf(component: Component, body = noteOf(component)): RepoRef | null {
  const ref = parseGitHubUrl(component.source_url, component.source_repo);
  // A file-type row that points at a whole repository installs the file its note names, if it names one.
  return ref && FILE_TYPES.includes(component.type) && !ref.path ? namedArtifact(body, ref) ?? ref : ref;
}

// MCP: derive a run-command (body snippet → npm package.json) and merge a
// server entry into the target CLI's MCP config.
function installMcp(report: InstallReport, body: string, ref: RepoRef, opts: InstallOptions): void {
  const layout = LAYOUTS[report.cli];
  const snippet = extractInstallSnippet(body);
  // The migrated MCP bodies often embed `Install: npx -y <name>` inline in the
  // description, so scan the whole body, not just the install section.
  let run = parseRunCommand(snippet) ?? parseRunCommand(body);
  if (!run) {
    const npm = fetchNpmName(ref);
    if (npm) run = { command: "npx", args: ["-y", npm] };
  }
  if (!run) {
    notInstalled(report, "names no command to start it, and its repository names no npm package");
    return;
  }
  // A command that downloads a package by name is written only when the registry says the package
  // comes from this component's own repository (fetch.ts checkPackage). Any other command (node,
  // python, uv run) runs files from a clone of the repository, so a config naming it would not start.
  if (!DOWNLOADING.has(run.command)) {
    notInstalled(report, `starts with \`${run.command} ${run.args.join(" ")}\`, which runs files from a clone of its repository`);
    return;
  }
  const pkg = packageOf(run);
  const verdict = pkg ? checkPackage(pkg, `${ref.owner}/${ref.repo}`) : { ok: false, why: "the command names no package" };
  if (!pkg || !verdict.ok) {
    notInstalled(
      report,
      `starts with \`${run.command} ${run.args.join(" ")}\`, which downloads ${pkg ? pkg.name : "a package"} from a public registry, and ${verdict.why}, not ${ref.owner}/${ref.repo}`,
    );
    return;
  }
  run = plainRun(run, pkg);

  const file = resolveMcpPath(report.root, layout.mcp);
  const result = mergeMcpServer(
    file,
    layout.mcp,
    report.component.name,
    { command: run.command, args: run.args },
    opts.force,
    opts.dryRun,
  );
  if (result.alreadyPresent) {
    report.steps.push({
      action: "skipped",
      detail: `${report.component.name} already in ${file} (use --force to overwrite)`,
    });
  } else {
    report.steps.push({
      action: "merged-mcp",
      // A dry run creates nothing, so it does not say "[created]" (CP138 T50: it read as done).
      detail: `${report.component.name} → ${file} (${run.command} ${run.args.join(" ")})${result.created ? (opts.dryRun ? " [new file]" : " [created]") : ""}`,
    });
    report.followUp.push(`Restart ${report.cli === "claude" ? "Claude Code" : report.cli} to load the MCP server.`);
  }
}

// Every file or link under a listed folder, with the folder it belongs in. Git keeps no empty folders, so an empty
// listing means the read failed: stop, rather than report a skill with files missing as installed.
function filesUnder(ref: RepoRef, entries: DirEntry[], dir: string): { entry: DirEntry; dir: string }[] {
  return entries.flatMap((entry): { entry: DirEntry; dir: string }[] => {
    if (entry.type !== "dir") return [{ entry, dir }];
    const inside = listDir(ref, entry.path);
    if (inside.length === 0) throw new Error(`could not list ${entry.path} in ${ref.owner}/${ref.repo}`);
    return filesUnder(ref, inside, `${dir}/${entry.name}`);
  });
}

// Skill: skills are directories (SKILL.md + siblings). Fetch the dir if the
// source points at one, else fetch the single SKILL.md and place it under
// <skillsDir>/<name>/SKILL.md.
function installSkill(report: InstallReport, ref: RepoRef, opts: InstallOptions): void {
  const spec = report.cli && LAYOUTS[report.cli].skills;
  if (!spec) {
    report.steps.push({ action: "print", detail: `${report.cli} has no skills directory.` });
    return;
  }
  const skillDir = `${spec.dir}/${report.component.name}`;
  // Determine the source directory: a blob URL's parent, a tree URL's path, or
  // the repo root.
  const sourceDir = ref.isFile ? ref.path.replace(/\/?[^/]+$/, "") : ref.path;
  const entries = sourceDir ? listDir(ref, sourceDir) : [];

  if (entries.length > 0) {
    let wrote = 0;
    // Only a folder with its own SKILL.md is one skill. A link to a file in a shared folder must not pull the whole tree.
    const isSkill = entries.some((e) => e.type !== "dir" && /^skill\.md$/i.test(e.name));
    const wanted = isSkill ? entries : entries.filter((e) => e.type !== "dir");
    // Everything is fetched before anything is written: half a skill on disk would load as if it were whole.
    const fetched = filesUnder(ref, wanted, skillDir).map((f) => ({ ...f, content: f.entry.type === "file" ? fetchBytes(ref, f.entry.path) : null }));
    for (const { entry, dir, content } of fetched) {
      if (content === null) {
        report.steps.push({ action: "skipped", detail: `${dir}/${entry.name} (a ${entry.type} in the repository: Armory does not follow it, so copy what it points to from the source)` });
        continue;
      }
      const step = writeComponentFile(report.root, { dir, ext: "" }, entry.name, content, opts.force, opts.dryRun);
      report.steps.push(step);
      if (step.action === "wrote-file") wrote += 1;
    }
    if (wrote === 0 && entries.length > 0) return;
    return;
  }

  // No dir listing — fetch a single SKILL.md.
  const skillFile = ref.isFile ? ref.path : `${ref.path ? `${ref.path}/` : ""}SKILL.md`;
  let content: string;
  try {
    content = fetchFile(ref, skillFile);
  } catch {
    notInstalled(report, `has no ${skillFile} in ${ref.owner}/${ref.repo}; the repository is not one skill Armory can place`);
    return;
  }
  // The file is there but its folder could not be listed: the skill may have more files, so do not claim it whole.
  if (sourceDir) {
    notInstalled(report, `sits in ${sourceDir} of ${ref.owner}/${ref.repo}, and GitHub did not list that folder, so its other files would be missing (try again after \`gh auth login\`)`);
    return;
  }
  report.steps.push(
    writeComponentFile(report.root, { dir: skillDir, ext: "" }, "SKILL.md", content, opts.force, opts.dryRun),
  );
}

// Single-file handlers (subagents, rules, workflows): fetch the source file and
// drop it into the typed dir with the CLI's extension.
function installSingleFile(report: InstallReport, ref: RepoRef, spec: DirSpec | null, opts: InstallOptions): void {
  if (!spec) {
    report.steps.push({ action: "print", detail: `${report.cli} has no home for ${report.component.type}.` });
    return;
  }
  // Prefer the exact blob path; else look for "<name>.md" at the repo root or in
  // the conventional dir, then any single markdown the dir listing surfaces.
  let sourcePath = ref.isFile ? ref.path : "";
  if (!sourcePath) {
    const guesses = [`${report.component.name}.md`];
    for (const g of guesses) {
      try {
        const content = fetchFile(ref, g);
        sourcePath = g;
        const step = writeComponentFile(report.root, spec, `${report.component.name}${spec.ext}`, content, opts.force, opts.dryRun);
        report.steps.push(step);
        return;
      } catch {
        // try next guess
      }
    }
    notInstalled(report, `points at the whole repository ${ref.owner}/${ref.repo}, not one file Armory can place`);
    return;
  }
  const content = fetchFile(ref, sourcePath);
  report.steps.push(
    writeComponentFile(report.root, spec, `${report.component.name}${spec.ext}`, content, opts.force, opts.dryRun),
  );
}

// Hook: fetch the script if the URL points at a file, then print the
// settings.json registration the user must add (hooks are wired by config).
function installHook(report: InstallReport, body: string, ref: RepoRef, opts: InstallOptions): void {
  const spec = LAYOUTS[report.cli].hooks;
  if (!ref.isFile) {
    notInstalled(report, `points at the whole repository ${ref.owner}/${ref.repo}, not a hook script Armory can place`);
    return;
  }
  if (spec) {
    const content = fetchFile(ref, ref.path);
    const fileName = ref.path.split("/").pop() ?? `${report.component.name}`;
    report.steps.push(writeComponentFile(report.root, spec, fileName, content, opts.force, opts.dryRun));
  }
  report.steps.push({
    action: "print",
    detail: `Register the hook in your settings.json "hooks" block. Install snippet:\n${extractInstallSnippet(body)}`,
  });
  report.followUp.push("Add the hook entry to settings.json, then restart the CLI.");
}

// Fallback for types with no install mechanism (plugins, evals, identity,
// observability, infrastructure, memory, clis-tools): print the snippet.
const KIND: Record<string, string> = {
  memory: "a memory system",
  "clis-tools": "a command-line tool",
  evals: "an evaluation tool",
  observability: "an observability tool",
  infrastructure: "infrastructure",
  identity: "an identity component",
};

function installPrintOnly(report: InstallReport): void {
  const kind = KIND[report.component.type] ?? `a ${report.component.type} component`;
  notInstalled(report, `is ${kind}: Armory has no file to put in your harness for it, and it installs with its own tool`);
}

// --- orchestrator -----------------------------------------------------------

export function runInstall(name: string, opts: InstallOptions): InstallReport {
  const named = componentsNamed(name);
  const [component] = named;
  if (!component) {
    throw new Error(`No component matched "${name}". Try \`armory search ${name}\`.`);
  }
  const shared = sharedName(named, "install");
  // A row for known malware stays listed as a warning, because the nightly crawl would add a removed one again.
  if (/^\s*do not install\b/i.test(component.description)) {
    throw new Error([`"${component.name}" is not installed. ${component.description.split(" Its own page said:")[0].trim()}`, ...shared].join(" "));
  }
  const root = opts.to ? opts.to : process.cwd();
  const cli = chooseCli(root, opts.cli);
  const report: InstallReport = {
    component,
    cli,
    root,
    steps: [],
    followUp: shared,
  };

  const body = noteOf(component);
  const source = sourceOf(component, body);

  const layout = LAYOUTS[cli];
  const type = component.type;
  if (!source) {
    if (type === "mcps" || FILE_TYPES.includes(type)) notInstalled(report, "has no GitHub source to fetch from");
    else installPrintOnly(report);
    return report;
  }
  // Every file comes from one commit, so a push during the install cannot mix two versions.
  const commit = FILE_TYPES.includes(type) ? commitOf(source) : null;
  const target = commit ? { ...source, ref: commit } : source;
  switch (type) {
    case "mcps":
      installMcp(report, body, source, opts);
      break;
    case "skills":
      installSkill(report, target, opts);
      break;
    case "subagents":
      installSingleFile(report, target, layout.subagents, opts);
      break;
    case "claudemd-rules":
      installSingleFile(report, target, layout["claudemd-rules"], opts);
      break;
    case "workflows":
      installSingleFile(report, target, layout.workflows, opts);
      break;
    case "hooks":
      installHook(report, body, target, opts);
      break;
    default:
      installPrintOnly(report);
  }
  // A skipped file is an older copy from an unknown commit, so name the commit only when every file was written.
  const wroteAll = report.steps.some((s) => s.action === "wrote-file") && !report.steps.some((s) => s.action === "skipped");
  if (commit && wroteAll) {
    const repo = `${source.owner}/${source.repo}`;
    report.followUp.push(
      `Note the commit these files come from: ${commit} of ${repo}. Before you install a newer one, read what changed: https://github.com/${repo}/compare/${commit}...${source.ref}`,
    );
  }
  // Claude Code keeps these names for its own commands and does not load a custom one that uses them. A steward
  // skill is left out: Claude Code reads that file as instructions, so it should keep its name.
  const reserved = type === "workflows" ? ["ship", "ship-local", "steward"] : type === "skills" ? ["ship", "ship-local"] : [];
  if (cli === "claude" && reserved.includes(component.name) && installedSomething(report)) {
    report.followUp.push(`Rename it, then restart Claude Code: recent versions keep /${component.name} for their own command and do not load this one.`);
  }
  return report;
}

/** True when the install wrote, merged, or found already in place at least one thing. */
export function installedSomething(report: InstallReport): boolean {
  return report.steps.some((s) => s.action !== "print");
}
