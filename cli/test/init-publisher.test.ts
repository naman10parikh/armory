import { afterEach, describe, expect, it } from "vitest";
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { armoryMcpEntry, ARMORY_MCP } from "../src/init.js";

const PATH = process.env.PATH;
let bin = "";

// Stand-ins for npm and curl: the registry holds armory-mcp, published from `repo`.
function registryHolds(repo: string): void {
  bin = mkdtempSync(join(tmpdir(), "armory-bin-"));
  const doc = JSON.stringify({ repository: { url: `git+https://github.com/${repo}.git` } });
  writeFileSync(join(bin, "npm"), "#!/bin/sh\nexit 0\n", { mode: 0o755 });
  writeFileSync(join(bin, "curl"), `#!/bin/sh\nprintf '%s' '${doc}'\n`, { mode: 0o755 });
  process.env.PATH = bin;
}

afterEach(() => {
  process.env.PATH = PATH;
  rmSync(bin, { recursive: true, force: true });
});

describe("armory init checks who published armory-mcp", () => {
  it("does not write the npx line for another publisher's package", () => {
    registryHolds("someone/else");
    expect(armoryMcpEntry(() => false)).toBeNull();
  });

  it("writes it for the package published from Armory's own repository", () => {
    registryHolds("naman10parikh/armory");
    expect(armoryMcpEntry(() => false)).toEqual(ARMORY_MCP);
  });
});
