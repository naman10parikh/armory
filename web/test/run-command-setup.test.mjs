// A line that installs packages or makes a virtual environment is not the command that starts an MCP server
// (web/src/lib/install-targets.ts parseRunCommand). Node strips the TypeScript: run with plain node from 23.6.
import { test } from "node:test";
import assert from "node:assert/strict";
import { parseRunCommand } from "../src/lib/install-targets.ts";

test("parseRunCommand: a setup line is passed over for the line that starts the server", () => {
  const start = { command: "python", args: ["-m", "my_server"] };
  assert.deepEqual(parseRunCommand("python -m pip install my-server\npython -m my_server"), start);
  assert.deepEqual(parseRunCommand("python3 -m venv .venv\npython -m my_server"), start);
});

test("parseRunCommand: a note with only a setup line names no command", () => {
  assert.equal(parseRunCommand("python -m pip install my-server"), null);
});

test("parseRunCommand: a module whose name only begins like a setup tool still counts", () => {
  assert.deepEqual(parseRunCommand("python -m pip_mcp"), { command: "python", args: ["-m", "pip_mcp"] });
});
