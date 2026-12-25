import { afterEach, beforeEach, describe, it, expect } from "vitest";
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { LAYOUTS, mergeMcpServer } from "../src/targets.js";

describe("codex config with a quoted server name", () => {
  let root = "";
  let file = "";
  const entry = { command: "npx", args: ["-y", "fresh"] };
  const merge = (force: boolean) => mergeMcpServer(file, LAYOUTS.codex.mcp, "github-mcp", entry, force, false);

  beforeEach(() => {
    root = mkdtempSync(join(tmpdir(), "armory-codex-"));
    file = join(root, "config.toml");
  });
  afterEach(() => rmSync(root, { recursive: true, force: true }));

  it("finds the table however its header is spelled, and never writes a second one", () => {
    const other = '[mcp_servers.other]\ncommand = "keep"\n';
    for (const head of ['[mcp_servers."github-mcp"]', "[mcp_servers.'github-mcp']", "  [ mcp_servers . github-mcp ]"]) {
      const before = `${head}\ncommand = "old"\n\n${other}`;
      writeFileSync(file, before);
      expect(merge(false).alreadyPresent).toBe(true);
      expect(readFileSync(file, "utf8")).toBe(before);

      merge(true);
      const after = readFileSync(file, "utf8");
      expect(after.match(/github-mcp/g)).toHaveLength(1);
      expect(after).not.toContain('"old"');
      expect(after).toContain('"fresh"');
      expect(after).toContain(other.trim());
    }
  });

  it("keeps another server whose quoted name starts with this one and a dot", () => {
    const dotted = '[mcp_servers."github-mcp.v2"]\ncommand = "keep"';
    writeFileSync(file, `[mcp_servers.github-mcp]\ncommand = "old"\n\n${dotted}\n`);
    merge(true);
    const after = readFileSync(file, "utf8");
    expect(after).toContain(dotted);
    expect(after).not.toContain('"old"');
    expect(after).toContain('"fresh"');
  });
});
