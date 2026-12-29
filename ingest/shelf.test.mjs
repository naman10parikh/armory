// The shelf a new contributor-feed row goes on (ingest/shelf.mjs). Zero-dep (node:test), no files touched.
import { test } from "node:test";
import assert from "node:assert/strict";
import { typeOf, freeSlug, titleFor, licenceOf, readmeLine } from "./shelf.mjs";

test("shelf: a tool that works on MCP servers is not filed as one", () => {
  const agentShield = "AI agent security scanner. Detect vulnerabilities in agent configurations, MCP servers, and tool " +
    "permissions. Available as CLI, GitHub Action, ECC plugin, and GitHub App integration.";
  assert.equal(typeOf("AgentShield", "https://github.com/affaan-m/agentshield", agentShield), "clis-tools");
});

test("shelf: an MCP server is still filed as one, by its name, its URL or its first sentence", () => {
  assert.equal(typeOf("Playwright MCP", "https://github.com/microsoft/playwright-mcp", "Browser automation for agents."), "mcps");
  assert.equal(typeOf("GitHub", "https://github.com/github/github-mcp-server", "GitHub's official server."), "mcps");
  assert.equal(typeOf("Context7", "https://github.com/upstash/context7",
    "Context7 MCP Server -- Up-to-date code documentation for LLMs and AI code editors"), "mcps");
  assert.equal(typeOf("Kit", "https://github.com/o/kit", "A Model Context Protocol server for tickets."), "mcps");
});

test("shelf: the other shelves still read the whole description", () => {
  assert.equal(typeOf("Kit", "https://github.com/o/kit", "A fast toolkit. Ships an OpenTelemetry exporter for tracing."), "observability");
  assert.equal(typeOf("Kit", "https://github.com/o/kit", "A fast toolkit. Scores agents on a public leaderboard."), "evals");
  assert.equal(typeOf("Kit", "https://github.com/o/kit", "A fast toolkit."), "clis-tools");
});

test("shelf: a repository's own name says it is a set of skills or a benchmark when its description does not", () => {
  assert.equal(typeOf("slavingia/skills", "https://github.com/slavingia/skills", "Based on The Minimalist Entrepreneur."), "skills");
  assert.equal(typeOf("RUA", "https://github.com/o/WebsiteBench", "Can agents rebuild websites?"), "evals");
  assert.equal(typeOf("LawBench", "https://github.com/o/law", "Benchmarking legal knowledge."), "evals");
  assert.equal(typeOf("Skillful", "https://github.com/o/skillful-ui", "A component library."), "clis-tools");
  assert.equal(typeOf("Workbench", "https://github.com/o/workbench-app", "A desktop app for notes."), "clis-tools");
});

test("licence: the name GitHub reads, and never a guess", () => {
  assert.equal(licenceOf("MIT"), "MIT");
  assert.equal(licenceOf("NOASSERTION"), "custom, see the repository");
  assert.equal(licenceOf(null), "unknown");
});

test("readme: the first plain paragraph, without badges, headings, code or links", () => {
  const md = "<h1>Kit</h1>\n\n[![CI](https://a/b.svg)](https://a)\n\n# Kit\n\n```\nnpm i kit\n```\n\nShort line.\n\n" +
    "**Kit** turns a [saved post](https://x) into a tested tool that your agent can call. It runs on your own machine.\n\nMore.";
  assert.equal(readmeLine("pip install numpy tiktoken python scripts/analysis.py numbers and then run it again"), "");
  assert.equal(readmeLine("First, install all dependencies and make sure that you are running a recent Python."), "");
  assert.equal(readmeLine(md, "o/kit"), "Kit turns a saved post into a tested tool that your agent can call. It runs on your own machine.");
  assert.equal(readmeLine("# Kit\n\n- one\n- two"), "");
  assert.equal(readmeLine("Yifei Gao 1, Jiang Wu 2, Xiaoyi Chen 1, Yifan Yang 1, Zhe Cui 2, Tianyi Ma 2"), "");
  assert.equal(readmeLine("For more information, see the documentation or the tutorial video on the site."), "");
  assert.equal(readmeLine("A plugin that serves our models on your own machine. It adds these things:"), "A plugin that serves our models on your own machine.");
  assert.ok(readmeLine("A " + "word ".repeat(100)).length <= 223);
});

test("slug: another repository's row holding the slug gives the new row -2, and existing rows never change", () => {
  const mcp = { name: "microsoft-playwright", type: "mcps", source_url: "https://github.com/microsoft/playwright-mcp" };
  const rows = [mcp];
  const before = JSON.stringify(rows);
  assert.equal(freeSlug("microsoft-playwright", "https://github.com/microsoft/playwright", rows), "microsoft-playwright-2");
  assert.equal(JSON.stringify(rows), before);
  assert.equal(freeSlug("o-free", "https://github.com/o/free", rows), "o-free");
  const two = [mcp, { name: "microsoft-playwright-2", source_url: "https://github.com/someone/else" }];
  assert.equal(freeSlug("microsoft-playwright", "https://github.com/microsoft/playwright", two), "microsoft-playwright-3");
});

test("slug: no second row for a repository that is listed already, or when a holder names no repository", () => {
  const listed = [{ name: "microsoft-playwright", source_url: "https://github.com/microsoft/playwright-mcp" },
    { name: "microsoft-playwright-2", source_url: "https://github.com/Microsoft/Playwright#readme" }];
  assert.equal(freeSlug("microsoft-playwright", "https://github.com/microsoft/playwright", listed), null);
  assert.equal(freeSlug("o-r", "https://github.com/o/r", [{ name: "o-r", source_url: "https://github.com/o/r/blob/main/SKILL.md" }]), null);
  assert.equal(freeSlug("o-r", "https://github.com/o/r", [{ name: "o-r", source_url: "https://mcp.so/server/o-r" }]), null);
});

test("name: a row that took a -2 shows its own slug, and the title reaches the catalog row only when set", async () => {
  const { componentOf, parseFrontmatter } = await import("./catalog.mjs");
  const rows = [{ name: "microsoft-playwright", type: "mcps", source_url: "https://github.com/microsoft/playwright-mcp" }];
  const slug = freeSlug("microsoft-playwright", "https://github.com/microsoft/playwright", rows);
  assert.equal(titleFor("microsoft-playwright", slug), "microsoft-playwright");
  assert.equal(titleFor("o-free", freeSlug("o-free", "https://github.com/o/free", rows)), undefined);
  const md = (extra) => `---\nname: ${slug}\n${extra}type: clis-tools\ndescription: >\n  Web testing.\n---\nbody\n`;
  const withTitle = componentOf(parseFrontmatter(md("title: microsoft-playwright\n")), "clis-tools", `${slug}.md`);
  assert.equal(withTitle.name, "microsoft-playwright-2");
  assert.equal(withTitle.title, "microsoft-playwright");
  assert.ok(!("title" in componentOf(parseFrontmatter(md("")), "clis-tools", `${slug}.md`)));
});
