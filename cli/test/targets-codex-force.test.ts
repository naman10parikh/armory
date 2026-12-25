import { describe, it, expect } from "vitest";
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { LAYOUTS, mergeMcpServer } from "../src/targets.js";

describe("mergeMcpServer on a Codex config", () => {
  it("--force replaces the server's table, so no table is defined twice", () => {
    const root = mkdtempSync(join(tmpdir(), "armory-codex-"));
    try {
      mkdirSync(join(root, ".codex"));
      const file = join(root, ".codex", "config.toml");
      writeFileSync(
        file,
        [
          'approval_policy = "never"',
          "",
          "[mcp_servers.armory]",
          'command = "old"',
          "args = [",
          '  "x",',
          "]",
          "",
          "[mcp_servers.armory.env]",
          'A = "1"',
          "",
          "# the other server",
          "[mcp_servers.armory-two]",
          'command = "two"',
          "",
        ].join("\n"),
      );
      mergeMcpServer(file, LAYOUTS.codex.mcp, "armory", { command: "npx", args: ["-y", "armory-mcp"] }, true, false);
      const text = readFileSync(file, "utf8");
      expect(text.split("[mcp_servers.armory]").length - 1).toBe(1);
      expect(text).not.toContain('"old"');
      expect(text).not.toContain("[mcp_servers.armory.env]");
      expect(text).toContain('command = "npx"');
      expect(text).toContain('approval_policy = "never"');
      expect(text).toContain('# the other server\n[mcp_servers.armory-two]\ncommand = "two"');
    } finally {
      rmSync(root, { recursive: true, force: true });
    }
  });
});
