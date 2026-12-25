import { describe, it, expect } from "vitest";
import { mkdtempSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { LAYOUTS, mergeMcpServer } from "../src/targets.js";

describe("mergeMcpServer on an OpenCode config", () => {
  it("writes the local server shape OpenCode reads", () => {
    const root = mkdtempSync(join(tmpdir(), "armory-opencode-"));
    try {
      const file = join(root, "opencode.json");
      const entry = { command: "npx", args: ["-y", "armory-mcp"], env: { LEVEL: "info" } };
      mergeMcpServer(file, LAYOUTS.opencode.mcp, "armory", entry, false, false);
      expect(JSON.parse(readFileSync(file, "utf8")).mcp.armory).toEqual({
        type: "local",
        command: ["npx", "-y", "armory-mcp"],
        environment: { LEVEL: "info" },
      });
    } finally {
      rmSync(root, { recursive: true, force: true });
    }
  });
});
