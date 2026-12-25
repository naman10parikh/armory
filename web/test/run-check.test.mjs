// The config an MCP page shows (web/src/lib/run-check.ts) comes from a command, never from a sentence that names a
// launcher. The module imports "server-only" and a JSON file, which only the site's build resolves, so this runs a
// copy without them. Node strips the TypeScript: run with plain node from 23.6.
import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { pathToFileURL } from "node:url";

let src = readFileSync(new URL("../src/lib/run-check.ts", import.meta.url), "utf8");
for (const [from, to] of [
  ['import "server-only";', ""],
  ['import checks from "@/data/install-check.json";', "const checks = { rows: {} };"],
  ['"./install-targets"', JSON.stringify(new URL("../src/lib/install-targets.ts", import.meta.url).href)],
]) {
  assert.ok(src.includes(from), `run-check.ts holds ${from} as this test expects`);
  src = src.replace(from, to);
}
const copy = join(mkdtempSync(join(tmpdir(), "armory-run-check-")), "run-check.ts");
writeFileSync(copy, src);
const { checkedRun } = await import(pathToFileURL(copy).href);
const run = (text) => checkedRun("mcps", "x", text, text);

test("checkedRun: a sentence that names a launcher is not a command", () => {
  for (const text of ["Run python code in a sandbox.", "Works with node and react projects.", "Use uv to manage packages."]) {
    assert.equal(run(text), null, text);
  }
});

test("checkedRun: uv tool downloads a package that nothing checked, so it is not shown", () => {
  for (const text of ["uv tool run some-server", "uv tool install some-server"]) assert.equal(run(text), null, text);
});

test("checkedRun: a command that runs local files is still shown as written", () => {
  for (const [command, ...args] of [
    ["node", "dist/index.js"],
    ["node", "/path/to/server"],
    ["python", "-m", "my_server"],
    ["python3", "server.py", "--stdio"],
    ["uv", "run", "my-server"],
    ["uv", "--directory", "/path/to/repo", "run", "my-server"],
  ]) {
    assert.deepEqual(run([command, ...args].join(" ")), { command, args });
  }
});
