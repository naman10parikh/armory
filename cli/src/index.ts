#!/usr/bin/env node
// Armory CLI — where agents gear up. Search, get, install, submit, list harness
// components (components). Reads the generated catalog.json (the contract) and
// installs components into whatever coding harness you're in. See CONTRIBUTING.md.
import { basename } from "node:path";
import { Command } from "commander";
import chalk from "chalk";
import { engineUrl, loadCatalog, readComponentBody, type Component } from "./catalog.js";
import { validateAndCopy, type SubmitResult } from "./submit.js";
import { componentsNamed, installedSomething, runInstall, sharedName, type InstallReport } from "./install.js";
import { harnessFromFlags, runInit } from "./init.js";
import { searchMemory } from "./memory.js";
import { readRuns, recordRun, runsLogPath } from "./runlog.js";
import { sandboxVet } from "./sandbox.js";

const program = new Command();

program
  .name("armory")
  .description("Armory: where agents gear up. Search and install harness components.")
  .version("0.1.0");

// The same row `armory install` takes when two shelves hold the name, so what is read or vetted is what installs.
// That there are others is said on stderr: stdout is the component's page, or JSON.
function findByName(name: string, command: string): Component | undefined {
  const named = componentsNamed(name);
  for (const line of sharedName(named, command)) console.error(chalk.yellow(line));
  return named[0];
}

const NAME = "component name, exactly as `armory search` prints it, or <type>/<name> (skills/playwright) when several components share the name";

function typeBadge(type: string): string {
  return chalk.cyan(`[${type}]`);
}

// --- search: keyword relevance over the catalog, enriched by the Universal engine ---------------
// The programmatic query surface for agents. A term in the name outweighs a tag, which outweighs the
// body (no LLM, no network) — the SAME simple scorer as GET /api/search and the MCP `search_components`
// tool, so all three rank identically. computeRows adds each hit's normalized component, domain,
// Universal score, and primary signal.
interface EngineRow {
  name: string; component: string; domain: string; url: string | null; desc: string;
  scores: { universal: number | null };
  primary: { key: string; value: number | null; pct: number; label: string } | null;
}

// The components a --component value lists: a shelf name ("tools") lists the whole shelf, a component key
// ("cli") only its own rows. Same answer as `armory rank`, the MCP tools and /api/search.
async function componentFilter(name: string | undefined): Promise<string[] | null> {
  if (!name) return null;
  return ((await import(engineUrl())) as typeof import("../../lib/rank.mjs")).componentsOf(name);
}

async function computeEngineRows(components: Component[]): Promise<EngineRow[]> {
  // The engine's .d.mts predates computeRows (it declares leaderboard/rows/facets); intersect the real
  // module type with the missing export so this stays type-safe without touching the engine or its types.
  const mod = (await import(engineUrl())) as typeof import("../../lib/rank.mjs") & {
    computeRows: (c: unknown[]) => EngineRow[];
  };
  return mod.computeRows(components); // same order as the input array (a .map)
}

const tokenize = (text: string): string[] =>
  text.toLowerCase().split(/[^a-z0-9]+/).filter((t) => t.length > 1);

function keywordScore(component: Component, qTerms: string[]): number {
  const name = new Set(tokenize(component.name));
  const tags = new Set(tokenize((component.tags || []).join(" ")));
  const desc = new Set(tokenize(component.description || ""));
  let s = 0;
  for (const term of qTerms) {
    if (name.has(term)) s += 3;
    if (tags.has(term)) s += 2;
    if (desc.has(term)) s += 1;
  }
  return s;
}

program
  .command("search")
  .description("Keyword-search components by name + description + tags, enriched with the Universal score; sliceable by component + domain.")
  .argument("<query>", "search terms")
  .option("-c, --component <name>", "filter to one shelf (tools|sandbox|dispatch|skills|mcps|memory|...) or component (cli|infra|workflow|mcp|skill|hook|subagent|rules|...)")
  .option("-d, --domain <domain>", "filter to one domain: front-end|back-end|browser|payments|ai-agents|...")
  .option("-t, --type <type>", "alias for --component (back-compat)")
  .option("-n, --limit <n>", "max results", "10")
  .option("--json", "emit JSON (for agents)", false)
  .action(async (query: string, opts: { component?: string; domain?: string; type?: string; limit: string; json: boolean }) => {
    const component = opts.component || opts.type;
    const qTerms = [...new Set(tokenize(query))];
    const components = loadCatalog().components;
    const rows = await computeEngineRows(components);
    const members = await componentFilter(component);
    const scored = components
      .map((c, i) => ({ row: rows[i], score: keywordScore(c, qTerms) }))
      .filter(
        ({ row, score }) =>
          score > 0 && (!members || members.includes(row.component)) && (!opts.domain || row.domain === opts.domain),
      )
      .sort(
        (a, b) =>
          b.score - a.score ||
          (b.row.scores.universal ?? -1) - (a.row.scores.universal ?? -1) ||
          a.row.name.localeCompare(b.row.name),
      );
    const items = scored.slice(0, Number(opts.limit) || 10).map(({ row }) => ({
      name: row.name, component: row.component, domain: row.domain, url: row.url ?? null,
      universal: row.scores.universal, primary: row.primary, desc: row.desc,
    }));

    if (opts.json) {
      console.log(JSON.stringify({ items, total: scored.length }, null, 2));
      return;
    }
    if (items.length === 0) {
      console.log(chalk.yellow(`No components matched "${query}".`));
      return;
    }
    const slice = [component, opts.domain].filter(Boolean).join(" × ");
    console.log(
      chalk.bold(`\nTop ${items.length} for "${query}"`) +
        (slice ? chalk.dim(`  ·  ${slice}`) : "") +
        chalk.dim(`  ·  ${scored.length} match${scored.length === 1 ? "" : "es"}\n`),
    );
    let rank = 0;
    for (const i of items) {
      rank += 1;
      const u = i.universal != null ? chalk.bold(String(i.universal).padStart(4)) : chalk.dim("   —");
      const prim =
        i.primary && i.primary.value != null ? chalk.yellow(`${i.primary.label} ${i.primary.value.toLocaleString()}`) : "";
      console.log(`${chalk.dim(String(rank).padStart(3))}  ${u}  ${chalk.green(i.name)} ${typeBadge(i.component)} ${chalk.dim(i.domain)} ${prim}`);
      if (i.desc) console.log(`      ${chalk.dim(i.desc.slice(0, 96))}`);
      if (i.url) console.log(`      ${chalk.blue(i.url)}`);
    }
    console.log("");
  });

program
  .command("get")
  .description("Print the full component markdown.")
  .argument("<name>", NAME)
  .action((name: string) => {
    const component = findByName(name, "get");
    if (!component) {
      console.error(chalk.red(`Component "${name}" not found.`));
      process.exitCode = 1;
      return;
    }
    console.log(readComponentBody(component));
  });

program
  .command("install")
  .description("Fetch a component and install it into your coding harness (claude/cursor/codex/opencode/gemini).")
  .argument("<name>", NAME)
  .option("-c, --cli <cli>", "target CLI: claude|cursor|codex|opencode|gemini (auto-detected if omitted)")
  .option("--to <dir>", "install root (defaults to the current directory)")
  .option("-f, --force", "overwrite existing files / MCP entries", false)
  .option("--dry-run", "print the install plan without writing anything", false)
  .action((name: string, opts: { cli?: string; to?: string; force: boolean; dryRun: boolean }) => {
    const start = Date.now();
    const log = (outcome: "ok" | "error", note: string): void => {
      if (!opts.dryRun) recordRun({ ts: new Date().toISOString(), command: "install", args: [name, ...(opts.cli ? ["--cli", opts.cli] : [])], durationMs: Date.now() - start, outcome, ...(outcome === "error" ? { error: note } : { note }) });
    };
    let report: InstallReport;
    try {
      report = runInstall(name, opts);
    } catch (err) {
      console.error(chalk.red(`install failed: ${(err as Error).message}`));
      log("error", (err as Error).message);
      process.exitCode = 1;
      return;
    }
    printInstallReport(report, opts.dryRun);
    // Nothing placed means the install did not happen: say so in the exit code too, so an agent can tell.
    if (!installedSomething(report)) process.exitCode = 1;
    log(installedSomething(report) ? "ok" : "error", `${report.component.name} → ${report.cli}`);
  });

function printInstallReport(report: InstallReport, dryRun: boolean): void {
  const done = installedSomething(report);
  const head = dryRun
    ? chalk.yellow(done ? "[dry-run] would install" : "[dry-run] would not install")
    : done
      ? chalk.bold("Installed")
      : chalk.red("Not installed");
  console.log(
    `\n${head} ${chalk.green(report.component.name)} ${typeBadge(report.component.type)} ${chalk.dim(`→ ${report.cli}`)}`,
  );
  console.log(chalk.dim(`  source: ${report.component.source_url}\n`));
  for (const step of report.steps) {
    if (step.action === "wrote-file") console.log(`  ${chalk.green("✓ wrote")} ${step.detail}`);
    else if (step.action === "merged-mcp") console.log(`  ${chalk.green("✓ mcp")}   ${step.detail}`);
    else if (step.action === "skipped") console.log(`  ${chalk.yellow("• skip")}  ${step.detail}`);
    else console.log(`\n${chalk.bold(step.detail)}\n`);
  }
  if (report.followUp.length > 0) {
    console.log(chalk.bold("\nNext steps:"));
    for (const f of [...new Set(report.followUp)]) console.log(`  - ${f}`);
  }
}

program
  .command("init")
  .description("Wire the Armory MCP server into your coding harness (one line, any harness).")
  .option("--claude", "target Claude Code (.mcp.json)", false)
  .option("--cursor", "target Cursor (.cursor/mcp.json)", false)
  .option("--codex", "target Codex (.codex/config.toml)", false)
  .option("--opencode", "target OpenCode (opencode.json)", false)
  .option("--gemini", "target Gemini CLI (.gemini/settings.json)", false)
  .option("-c, --cli <cli>", "same as the flags above: claude|cursor|codex|opencode|gemini (auto-detected if omitted)")
  .option("--to <dir>", "project root (defaults to the current directory)")
  .option("-f, --force", "overwrite an existing `armory` MCP entry", false)
  .option("--dry-run", "print what would be written without writing", false)
  .action((opts: Record<string, unknown> & { cli?: string; to?: string; force: boolean; dryRun: boolean }) => {
    try {
      const { cli, result } = runInit({ cli: opts.cli ?? harnessFromFlags(opts), to: opts.to, force: opts.force, dryRun: opts.dryRun });
      const head = opts.dryRun ? chalk.yellow("[dry-run] would write") : chalk.bold("Armory MCP");
      if (result.alreadyPresent) {
        console.log(`${head} ${chalk.dim(`→ ${cli}`)}\n  ${chalk.yellow("• skip")}  ${result.file} already has an \`armory\` server (use --force to overwrite)`);
        return;
      }
      const verb = opts.dryRun ? (result.created ? "would create" : "would merge into") : result.created ? "✓ created" : "✓ merged";
      console.log(`${head} ${chalk.dim(`→ ${cli}`)}\n  ${chalk.green(verb)} ${result.file}`);
      console.log(chalk.dim("  restart the harness, then ask it to search Armory — e.g. \"find a browser MCP\""));
    } catch (err) {
      console.error(chalk.red(`init failed: ${(err as Error).message}`));
      process.exitCode = 1;
    }
  });

program
  .command("submit")
  .description("Validate a component file's frontmatter and copy it into incoming/.")
  .requiredOption("-f, --file <path>", "path to the component markdown file")
  .action((opts: { file: string }) => {
    const start = Date.now();
    const log = (outcome: "ok" | "error", detail: string): void =>
      recordRun({ ts: new Date().toISOString(), command: "submit", args: [basename(opts.file)], durationMs: Date.now() - start, outcome, ...(outcome === "error" ? { error: detail } : { note: detail }) });
    let result: SubmitResult;
    try {
      result = validateAndCopy(opts.file);
    } catch (err) {
      console.error(chalk.red(`Submit failed: ${(err as Error).message}`));
      log("error", (err as Error).message);
      process.exitCode = 1;
      return;
    }
    if (!result.ok) {
      console.error(chalk.red(`Validation failed for ${basename(opts.file)}:`));
      for (const e of result.errors) console.error(chalk.red(`  - ${e}`));
      log("error", result.errors.join("; "));
      process.exitCode = 1;
      return;
    }
    log("ok", `${result.name} → ${result.dest}`);
    console.log(chalk.green(`Submitted "${result.name}" → ${result.dest}`));
    console.log(chalk.dim("It will be promoted to components/ after a quick verify."));
  });

program
  .command("list")
  .description("Show counts and component names, optionally filtered by type.")
  .option("-t, --type <type>", "filter to one component type")
  .action((opts: { type?: string }) => {
    const catalog = loadCatalog();
    let components = catalog.components;
    if (opts.type) components = components.filter((e) => e.type === opts.type);
    console.log(
      chalk.bold(
        `\n${components.length} component(s)${opts.type ? ` of type ${opts.type}` : ` across ${Object.keys(catalog.counts.by_type).length} types`}\n`
      )
    );
    if (!opts.type) {
      for (const [type, count] of Object.entries(catalog.counts.by_type)) {
        if (count > 0) console.log(`  ${typeBadge(type)} ${chalk.dim(String(count))}`);
      }
      console.log("");
    }
    for (const e of components) {
      console.log(`  ${chalk.green(e.name)} ${chalk.dim(e.type)}`);
    }
  });

interface RankRow {
  name: string; component: string; domain: string; url?: string;
  universal: number | null; stars: number | null; tested: number | null; mentions: number | null; desc: string;
}
interface RankResult {
  items: RankRow[]; total: number; sort: string; dir: string; facets: { total: number };
  /** Set when the component lists only rows made for its job (infra, cli, tool, workflow). */
  fit: { purpose: string; filed: number; left_out: number } | null;
}

// The Universal ranking engine (portable ESM shared with the site + MCP): the clone's, or the copy an
// installed package carries (catalog.ts engineUrl). Dynamic import keeps the TS build decoupled from it.
async function rankEngine(): Promise<{ leaderboard: (o: object) => RankResult }> {
  return (await import(engineUrl())) as { leaderboard: (o: object) => RankResult };
}

program
  .command("rank")
  .description("Rank open-source building blocks by Universal score (or another axis), sliceable by component + domain.")
  .option("-c, --component <name>", "filter to one shelf (tools|sandbox|dispatch|skills|mcps|memory|...) or component (cli|infra|workflow|mcp|skill|hook|subagent|rules|...)")
  .option("-d, --domain <domain>", "filter to one domain: front-end|back-end|browser|payments|ai-agents|...")
  .option("-s, --sort <axis>", "universal|popular|tested|practitioner|stars|name", "universal")
  .option("--asc", "ascending instead of descending", false)
  .option("-n, --limit <n>", "max results", "20")
  .option("--json", "emit JSON (for agents)", false)
  .action(async (opts: { component?: string; domain?: string; sort: string; asc: boolean; limit: string; json: boolean }) => {
    const { leaderboard } = await rankEngine();
    const lb = leaderboard({
      component: opts.component, domain: opts.domain, sort: opts.sort,
      dir: opts.asc ? "asc" : "desc", limit: Number(opts.limit) || 20,
    });
    if (opts.json) { console.log(JSON.stringify(lb, null, 2)); return; }
    const slice = [opts.component, opts.domain].filter(Boolean).join(" × ") || "everything";
    console.log(chalk.bold(`\nTop ${lb.items.length} in ${slice}`) + chalk.dim(`  ·  ${lb.total.toLocaleString()} of ${lb.facets.total.toLocaleString()} · by ${lb.sort} ${lb.dir}\n`));
    if (lb.fit && lb.fit.left_out > 0) {
      console.log(chalk.dim(`Lists only rows made to ${lb.fit.purpose}: ${lb.total.toLocaleString()} of the ${lb.fit.filed.toLocaleString()} filed here. \`armory search\` still finds the rest.\n`));
    }
    let rank = 0;
    for (const i of lb.items) {
      rank++;
      const u = i.universal != null ? chalk.bold(String(i.universal).padStart(4)) : chalk.dim("   —");
      const star = i.stars != null ? chalk.yellow(`★${i.stars.toLocaleString()}`) : "";
      const ment = i.mentions != null ? chalk.magenta(`♦${i.mentions}`) : "";
      console.log(`${chalk.dim(String(rank).padStart(3))}  ${u}  ${chalk.green(i.name)} ${typeBadge(i.component)} ${chalk.dim(i.domain)} ${star} ${ment}`);
      if (i.desc) console.log(`      ${chalk.dim(i.desc.slice(0, 96))}`);
      if (i.url) console.log(`      ${chalk.blue(i.url)}`);
    }
    console.log("");
  });

program
  .command("memory-search")
  .description("Search Armory's own memory (MEMORY.md, SOUL.md, the operating docs, docs/) with BM25.")
  .argument("<query>", "what to recall")
  .option("-n, --limit <n>", "max results", "5")
  .option("--json", "emit JSON (for agents)", false)
  .action((query: string, opts: { limit: string; json: boolean }) => {
    const hits = searchMemory(query, undefined, Number(opts.limit) || 5);
    if (opts.json) { console.log(JSON.stringify(hits, null, 2)); return; }
    if (hits.length === 0) { console.log(chalk.yellow(`No memory matches "${query}".`)); return; }
    for (const h of hits) {
      console.log(`${chalk.green(h.file)}${h.heading ? chalk.dim(` · ${h.heading}`) : ""} ${chalk.dim(`(${h.score.toFixed(1)})`)}`);
      for (const line of h.context) console.log(`    ${chalk.dim(line.slice(0, 110))}`);
    }
  });

program
  .command("runs")
  .description("Show the audit trail of state-changing runs (install, submit, sandbox-run).")
  .option("-n, --limit <n>", "how many recent runs", "20")
  .option("--json", "emit JSON (for agents)", false)
  .action((opts: { limit: string; json: boolean }) => {
    const runs = readRuns(Number(opts.limit) || 20);
    if (opts.json) { console.log(JSON.stringify(runs, null, 2)); return; }
    console.log(chalk.dim(`${runs.length} run(s) in ${runsLogPath()}`));
    for (const r of runs) {
      const mark = r.outcome === "ok" ? chalk.green("ok   ") : chalk.red("error");
      console.log(`${chalk.dim(r.ts)} ${mark} ${r.command} ${r.args.join(" ")} ${chalk.dim(`${r.durationMs}ms`)} ${chalk.dim(r.note ?? r.error ?? "")}`);
    }
  });

program
  .command("sandbox-run")
  .description("Vet a component inside an isolated E2B sandbox before you install it (needs E2B_API_KEY).")
  .argument("<name>", NAME)
  .option("--json", "emit JSON (for agents)", false)
  .action(async (name: string, opts: { json: boolean }) => {
    const start = Date.now();
    const component = findByName(name, "sandbox-run");
    if (!component) {
      console.error(chalk.red(`No component named "${name}". Try: armory search "${name}"`));
      process.exitCode = 1;
      return;
    }
    try {
      const report = await sandboxVet(component);
      recordRun({ ts: new Date().toISOString(), command: "sandbox-run", args: [name], durationMs: Date.now() - start, outcome: "ok", note: `${report.verdict} (sandbox ${report.sandboxId})` });
      if (opts.json) { console.log(JSON.stringify(report, null, 2)); return; }
      console.log(`${chalk.bold(report.component)} ${chalk.dim(report.repo)}`);
      console.log(`  files ${report.files} · manifests ${report.manifests.join(", ") || "none"} · tests ${report.hasTests ? "yes" : "no"}`);
      console.log(`  install-time scripts: ${report.installScripts.join(", ") || "none"}`);
      if (report.otherFolders.length) console.log(`  in its other packages: ${report.otherFolders.join(", ")}`);
      console.log(`  ${report.installScripts.length || report.otherFolders.length ? chalk.yellow(report.verdict) : chalk.green(report.verdict)}`);
      console.log(chalk.dim(`  not read: ${report.notRead}`));
    } catch (err) {
      recordRun({ ts: new Date().toISOString(), command: "sandbox-run", args: [name], durationMs: Date.now() - start, outcome: "error", error: (err as Error).message });
      console.error(chalk.red(`sandbox-run failed: ${(err as Error).message}`));
      process.exitCode = 1;
    }
  });

program.parseAsync(process.argv).catch((err: unknown) => {
  console.error(chalk.red(`armory: ${(err as Error).message}`));
  process.exitCode = 1;
});
