// Claude Code keeps /ship, /ship-local and /steward for its own commands and does not load a custom one that
// uses them, so `armory install ship` must say to rename the file it wrote. No network: the fetches are stubbed.
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterAll, beforeAll, expect, test, vi } from "vitest";

vi.mock("../src/fetch.js", async (importOriginal) => ({
  ...(await importOriginal<typeof import("../src/fetch.js")>()),
  fetchFile: () => "# stub\n",
  listDir: () => [{ name: "SKILL.md", type: "file", path: "skills/ship-local/SKILL.md" }],
  fetchBytes: () => Buffer.from("# stub\n"),
  commitOf: () => null,
}));

import { runInstall } from "../src/install.js";

const row = (name: string, type: string) => ({
  name,
  type,
  description: `${name} component`,
  source_repo: "acme/kit",
  source_url: `https://github.com/acme/kit/blob/main/${type}/${name}.md`,
  license: "MIT",
  cli_compat: ["claude"],
  maturity: "beta",
  stars: null,
  eval_score: null,
  verified_at: "2026-12-25",
  related: [],
  tags: [],
  path: `components/${type}/${name}.md`,
});

let root = "";
const before = process.env.ENGRAM_ROOT;

beforeAll(() => {
  root = mkdtempSync(join(tmpdir(), "armory-reserved-"));
  const components = [row("ship", "workflows"), row("ship-local", "skills"), row("steward", "skills"), row("deploy", "workflows")];
  writeFileSync(join(root, "catalog.json"), JSON.stringify({ generated_at: "", counts: { total: components.length, by_type: {} }, components }));
  process.env.ENGRAM_ROOT = root;
});

afterAll(() => {
  if (before === undefined) delete process.env.ENGRAM_ROOT;
  else process.env.ENGRAM_ROOT = before;
  rmSync(root, { recursive: true, force: true });
});

const followUp = (name: string, cli: string) => runInstall(name, { cli, to: root, force: false, dryRun: true }).followUp;

test("a command or skill whose name Claude Code keeps comes with the rename step", () => {
  expect(followUp("ship", "claude").join()).toMatch(/Rename it.*\/ship /);
  expect(followUp("ship-local", "claude").join()).toMatch(/Rename it.*\/ship-local /);
});

test("another name, another harness and a steward skill get no such step", () => {
  expect(followUp("deploy", "claude")).toEqual([]);
  expect(followUp("ship", "cursor")).toEqual([]);
  expect(followUp("steward", "claude")).toEqual([]);
});
