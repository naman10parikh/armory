// The MCP command a detail page may show (web/src/lib/install-targets.ts parseRunCommand). A local command has no
// registry check after it, so a sentence that only mentions python or node must not become a config. Node strips the
// TypeScript: run with Node 22.6 or newer and --experimental-strip-types, or plain node from 23.6.
import { test } from "node:test";
import assert from "node:assert/strict";
import { parseRunCommand } from "../src/lib/install-targets.ts";

test("parseRunCommand: a sentence that mentions a language is not a command", () => {
  for (const text of [
    "Sandboxed server that executes python code in isolation.",
    "Runs on node and exposes three tools.",
    "Requires python 3.10 or later.",
    "Built with uv for packaging.",
  ]) {
    assert.equal(parseRunCommand(text), null, text);
  }
});

test("parseRunCommand: a real command is still found, also below a sentence that mentions a language", () => {
  const cases = [
    ["node dist/index.js", { command: "node", args: ["dist/index.js"] }],
    ["Run `python -m my_server`.", { command: "python", args: ["-m", "my_server"] }],
    ["$ uv run server.py", { command: "uv", args: ["run", "server.py"] }],
    ["Install: `npx -y a-mcp`.", { command: "npx", args: ["-y", "a-mcp"] }],
    ["Executes python code.\npython3 server.py", { command: "python3", args: ["server.py"] }],
  ];
  for (const [text, want] of cases) assert.deepEqual(parseRunCommand(text), want, text);
});
