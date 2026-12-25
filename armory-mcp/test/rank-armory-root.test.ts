import { afterEach, beforeEach, describe, it, expect } from "vitest";
import { copyFileSync, mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { InMemoryTransport } from "@modelcontextprotocol/sdk/inMemory.js";
import { createServer } from "../src/index.js";

const HERE = dirname(fileURLToPath(import.meta.url));

describe("rank_components with ARMORY_ROOT", () => {
  let root: string;
  const before = process.env.ARMORY_ROOT;

  beforeEach(() => {
    root = mkdtempSync(join(tmpdir(), "armory-rank-"));
    copyFileSync(join(HERE, "fixture-catalog.json"), join(root, "catalog.json"));
    process.env.ARMORY_ROOT = root;
  });

  afterEach(() => {
    if (before === undefined) delete process.env.ARMORY_ROOT;
    else process.env.ARMORY_ROOT = before;
    rmSync(root, { recursive: true, force: true });
  });

  it("ranks the catalog in that folder, the one search_components reads", async () => {
    const [clientSide, serverSide] = InMemoryTransport.createLinkedPair();
    const client = new Client({ name: "test", version: "0.0.0" });
    await createServer().connect(serverSide);
    await client.connect(clientSide);
    const res = await client.callTool({ name: "rank_components", arguments: { component: "mcps" } });
    const lb = JSON.parse((res.content as { text: string }[])[0].text) as { items: { name: string }[]; facets: { total: number } };
    expect(lb.facets.total).toBe(4);
    expect(lb.items.map((i) => i.name).sort()).toEqual(["playwright-mcp", "stagehand"]);
    await client.close();
  }, 30_000);
});
