#!/usr/bin/env node
// Component MCP server — exposes the agent-native brain over stdio so any MCP
// client can search, fetch, and submit harness components (components).
import { realpathSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { StdioServerTransport } from "@modelcontextprotocol/sdk/server/stdio.js";
import { z } from "zod";
import {
  engineUrl,
  fetchComponentBody,
  loadCatalog,
  type Component,
} from "./catalog.js";
import { submitMarkdown } from "./submit.js";

// Enriched shape returned by the shared engine's computeRows (a normalized component + domain, a 0-100
// Universal score, and the primary popularity signal). Used by the `search_components` tool below.
interface EngineRow {
  name: string; component: string; domain: string; url: string | null; desc: string;
  scores: { universal: number | null };
  primary: { key: string; value: number | null; pct: number; label: string } | null;
}

const tokenize = (text: string): string[] =>
  text.toLowerCase().split(/[^a-z0-9]+/).filter((t) => t.length > 1);

// Simple, deterministic keyword score: a term in the name outweighs a tag, which outweighs the body.
// No LLM, no network — the SAME scorer as the CLI `search` command and GET /api/search.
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

export function createServer(): McpServer {
  const server = new McpServer({ name: "armory", version: "0.1.0" });

  server.registerTool(
    "get_component",
    {
      title: "Get component",
      description:
        "Fetch the full markdown of a single Armory component by exact name (frontmatter + body, including its install/invoke block). When several components share the name, it returns one of them, most stars first, and says how to ask for the others.",
      annotations: { readOnlyHint: true },
      inputSchema: z.object({
        name: z.string().min(1).describe("exact component name (kebab-case), or <type>/<name> (skills/playwright) when several components share the name"),
      }),
    },
    async ({ name }) => {
      // Two shelves can hold the name: take the one more people use, the row `armory get` and `armory install` take, and
      // say that there are others. A shelf holds a name once, so `<type>/<name>` is always one component.
      const asked = name.trim();
      const [component, ...others] = loadCatalog()
        .components.filter((e: Component) => e.name === asked || `${e.type}/${e.name}` === asked)
        .sort((a, b) => (b.stars ?? 0) - (a.stars ?? 0));
      if (!component) {
        return {
          isError: true,
          content: [{ type: "text" as const, text: `Component "${name}" not found.` }],
        };
      }
      const texts = [await fetchComponentBody(component)];
      if (others.length > 0) {
        const owner = (c: Component): string => `${c.type}/${c.name} (${c.source_repo || c.source_url})`;
        texts.push(`${component.name} is the name of ${others.length + 1} components. This is ${owner(component)}: no other has more stars. For another, call this tool with its type before the name: ${others.map(owner).join(", ")}.`);
      }
      return { content: texts.map((text) => ({ type: "text" as const, text })) };
    }
  );

  server.registerTool(
    "submit_component",
    {
      title: "Submit component",
      description:
        "Validate an Armory component's frontmatter against the contract and drop it into incoming/ for verify + promotion.",
      inputSchema: z.object({
        markdown: z
          .string()
          .min(1)
          .describe("the full component markdown (YAML frontmatter + body)"),
      }),
    },
    async ({ markdown }) => {
      const result = submitMarkdown(markdown);
      if (!result.ok) {
        return {
          isError: true,
          content: [
            {
              type: "text" as const,
              text: `Validation failed:\n${result.errors.map((e) => `- ${e}`).join("\n")}`,
            },
          ],
        };
      }
      return {
        content: [
          {
            type: "text" as const,
            text: `Submitted "${result.name}" → ${result.dest}. It will be promoted after verify.`,
          },
        ],
      };
    }
  );

  server.registerTool(
    "rank_components",
    {
      title: "Rank components",
      description:
        "Rank the open-source building blocks in the Armory catalog by a Universal score (or another axis), sliceable by component type and domain. Use to find the BEST or TRENDING tool in a space, for example the top MCP for browser automation, or the leading front-end CLI. Returns ranked JSON with a 0-100 Universal score, GitHub stars, measured test score, and community mentions. The Universal score normalizes each signal within its own kind so a docs page ranks fairly against a 40k-star repo. Pass a shelf name (tools, sandbox, dispatch, skills, mcps, ...) to rank a whole shelf of the site. The Sandbox, Tools and Dispatch shelves list only rows made for that job (sandboxes, terminal commands, orchestration); `fit` names the job and counts the rows left out.",
      annotations: { readOnlyHint: true },
      inputSchema: z.object({
        component: z
          .string()
          .optional()
          .describe("filter to one shelf (tools|sandbox|dispatch|skills|mcps|memory|evals|...) or component type (cli|infra|workflow|mcp|skill|hook|subagent|rules|...)"),
        domain: z
          .string()
          .optional()
          .describe("filter to one domain: front-end|back-end|browser|payments|ai-agents|database|auth|search|devops|comms|..."),
        sort: z
          .enum(["universal", "popular", "tested", "practitioner", "stars", "name"])
          .default("universal")
          .describe("ranking axis: universal (default) | popular (stars) | tested | practitioner (mentions) | stars | name"),
        ascending: z.boolean().default(false).describe("ascending instead of descending"),
        limit: z.number().int().positive().max(100).default(20),
      }),
    },
    async ({ component, domain, sort, ascending, limit }) => {
      const { leaderboard, computeRows, rankRows } = (await import(engineUrl())) as typeof import("../../lib/rank.mjs") & {
        computeRows: (c: unknown[]) => unknown[];
        rankRows: (rows: unknown[], query: object) => unknown;
      };
      const query = { component, domain, sort, dir: ascending ? ("asc" as const) : ("desc" as const), limit };
      // leaderboard reads (and caches) the catalog beside the engine; ARMORY_ROOT names another one.
      const lb = process.env.ARMORY_ROOT ? rankRows(computeRows(loadCatalog().components), query) : leaderboard(query);
      return { content: [{ type: "text" as const, text: JSON.stringify(lb, null, 2) }] };
    }
  );

  server.registerTool(
    "search_components",
    {
      title: "Search components",
      description:
        "Keyword-search the Armory catalog of open-source agent components (MCP servers, skills, hooks, sub-agents, rules, CLIs) by name, description and tags. Returns ranked JSON, each hit with its component type, domain, 0-100 Universal score and primary signal. Use to find the parts that match a task phrase, for example 'browser automation' MCPs or 'oauth' skills. Search finds by words; rank_components orders a whole shelf or domain by score.",
      annotations: { readOnlyHint: true },
      inputSchema: z.object({
        query: z.string().min(1).describe("search terms"),
        component: z
          .string()
          .optional()
          .describe("filter to one shelf (tools|sandbox|dispatch|skills|mcps|memory|evals|...) or component type (cli|infra|workflow|mcp|skill|hook|subagent|rules|...)"),
        domain: z
          .string()
          .optional()
          .describe("filter to one domain: front-end|back-end|browser|payments|ai-agents|database|auth|search|devops|comms|..."),
        limit: z.number().int().positive().max(100).default(20),
      }),
    },
    async ({ query, component, domain, limit }) => {
      const components = loadCatalog().components;
      // The engine's .d.mts predates computeRows (it declares leaderboard/rows/facets); intersect the
      // real module type with the missing export to stay type-safe without touching the engine or types.
      const { computeRows, componentsOf } = (await import(engineUrl())) as typeof import("../../lib/rank.mjs") & {
        computeRows: (c: unknown[]) => EngineRow[];
      };
      const rows = computeRows(components); // same order as components (a .map)
      // A shelf name ("tools") lists the whole shelf, a component key ("cli") its own rows, as in rank_components.
      const members = component ? componentsOf(component) : null;
      const qTerms = [...new Set(tokenize(query))];
      const scored = components
        .map((c, i) => ({ row: rows[i], score: keywordScore(c, qTerms) }))
        .filter(
          ({ row, score }) =>
            score > 0 && (!members || members.includes(row.component)) && (!domain || row.domain === domain),
        )
        .sort(
          (a, b) =>
            b.score - a.score ||
            (b.row.scores.universal ?? -1) - (a.row.scores.universal ?? -1) ||
            a.row.name.localeCompare(b.row.name),
        );
      const items = scored.slice(0, limit).map(({ row }) => ({
        name: row.name, component: row.component, domain: row.domain, url: row.url,
        universal: row.scores.universal, primary: row.primary, desc: row.desc,
      }));
      return {
        content: [{ type: "text" as const, text: JSON.stringify({ items, total: scored.length }, null, 2) }],
      };
    }
  );

  return server;
}

async function main(): Promise<void> {
  const server = createServer();
  const transport = new StdioServerTransport();
  await server.connect(transport);
  // stdio servers log to stderr only — stdout is the JSON-RPC channel.
  process.stderr.write("armory-mcp: listening on stdio\n");
}

// Only auto-start when invoked directly (so tests can import createServer). npx and a global install start
// this file through a bin symlink: argv[1] is then the link and import.meta.url the file it points to, so
// the two are compared as real paths (CP138 T50: the installed bin exited without answering initialize).
function invokedDirectly(): boolean {
  const entry = process.argv[1];
  if (entry === undefined) return false;
  try {
    return realpathSync(entry) === fileURLToPath(import.meta.url);
  } catch {
    return false;
  }
}
if (invokedDirectly()) {
  main().catch((err: unknown) => {
    process.stderr.write(`armory-mcp fatal: ${(err as Error).message}\n`);
    process.exitCode = 1;
  });
}
