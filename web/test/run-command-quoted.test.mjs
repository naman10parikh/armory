// A local command quoted in a sentence ends at its closing backtick (web/src/lib/install-targets.ts parseRunCommand), so
// the sentence never lands in a server config. Node strips the TypeScript: run with plain node from 23.6.
import { test } from "node:test";
import assert from "node:assert/strict";
import { buildSnippet, parseRunCommand } from "../src/lib/install-targets.ts";

test("parseRunCommand: a quoted local command stops at its closing backtick", () => {
  assert.deepEqual(parseRunCommand("Run `python server.py` to start the server."), { command: "python", args: ["server.py"] });
  assert.deepEqual(parseRunCommand("Build it, then `$ node dist/index.js --stdio`, and restart."), {
    command: "node",
    args: ["dist/index.js", "--stdio"],
  });
});

test("parseRunCommand: an unquoted local command and a quoted download read as before", () => {
  assert.deepEqual(parseRunCommand("python3 server.py --stdio"), { command: "python3", args: ["server.py", "--stdio"] });
  assert.deepEqual(parseRunCommand("Install: `npx -y some-mcp`."), { command: "npx", args: ["-y", "some-mcp"] });
});

test("buildSnippet: the config holds the command and none of the sentence", () => {
  const row = { name: "x", type: "mcps", description: "Run `python server.py` to start the server.", source_url: "", cli_compat: [] };
  assert.deepEqual(JSON.parse(buildSnippet(row, "claude").config), { mcpServers: { x: { command: "python", args: ["server.py"] } } });
});
