import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { copyFileSync, mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { InMemoryTransport } from "@modelcontextprotocol/sdk/inMemory.js";
import { createServer } from "../src/index.js";

const HERE = dirname(fileURLToPath(import.meta.url));
const root = mkdtempSync(join(tmpdir(), "armory-mcp-"));
const before = process.env.ARMORY_ROOT;
const client = new Client({ name: "armory-mcp-test", version: "1.0.0" });

beforeAll(async () => {
  copyFileSync(join(HERE, "fixture-catalog.json"), join(root, "catalog.json"));
  process.env.ARMORY_ROOT = root;
  const [clientSide, serverSide] = InMemoryTransport.createLinkedPair();
  await createServer().connect(serverSide);
  await client.connect(clientSide);
});

afterAll(async () => {
  await client.close();
  if (before === undefined) delete process.env.ARMORY_ROOT;
  else process.env.ARMORY_ROOT = before;
  rmSync(root, { recursive: true, force: true });
});

describe("tools (mcp)", () => {
  it("offers one search tool and marks only the lookups read-only", async () => {
    const { tools } = await client.listTools();
    const readOnly = Object.fromEntries(tools.map((t) => [t.name, t.annotations?.readOnlyHint === true]));
    expect(readOnly).toEqual({
      search_components: true,
      get_component: true,
      rank_components: true,
      submit_component: false,
    });
  });

  it("search_components returns scored hits for a shelf", async () => {
    const result = await client.callTool({
      name: "search_components",
      arguments: { query: "browser", component: "mcps" },
    });
    const [{ text }] = result.content as { text: string }[];
    const { items, total } = JSON.parse(text) as { items: { name: string; component: string }[]; total: number };
    expect(total).toBe(2);
    expect(items.map((i) => i.name)).toEqual(["playwright-mcp", "stagehand"]);
    expect(items.every((i) => i.component === "mcp")).toBe(true);
  });
});
