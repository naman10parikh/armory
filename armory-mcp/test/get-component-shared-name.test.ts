import { afterEach, beforeEach, describe, it, expect } from "vitest";
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { InMemoryTransport } from "@modelcontextprotocol/sdk/inMemory.js";
import { createServer } from "../src/index.js";

const row = (type: string, stars: number) => ({
  name: "mempalace", type, description: "Agent memory", source_repo: "", source_url: `https://github.com/${type}/mempalace`,
  license: "MIT", cli_compat: [], maturity: "stable", stars, eval_score: null, verified_at: "2026-05-26",
  related: [], tags: ["memory"], path: `components/${type}/mempalace.md`,
});

describe("get_component when two shelves hold the name", () => {
  let root: string;
  const before = process.env.ARMORY_ROOT;

  beforeEach(() => {
    root = mkdtempSync(join(tmpdir(), "armory-get-"));
    for (const type of ["mcps", "memory"]) {
      mkdirSync(join(root, "brain", "components", type), { recursive: true });
      writeFileSync(join(root, "brain", "components", type, "mempalace.md"), `the ${type} note`);
    }
    const components = [row("mcps", 3), row("memory", 61061)];
    writeFileSync(join(root, "catalog.json"), JSON.stringify({ generated_at: "", counts: { total: 2, by_type: {} }, components }));
    process.env.ARMORY_ROOT = root;
  });

  afterEach(() => {
    if (before === undefined) delete process.env.ARMORY_ROOT;
    else process.env.ARMORY_ROOT = before;
    rmSync(root, { recursive: true, force: true });
  });

  const get = async (name: string): Promise<{ isError?: unknown; texts: string[] }> => {
    const [clientSide, serverSide] = InMemoryTransport.createLinkedPair();
    const client = new Client({ name: "test", version: "0.0.0" });
    await createServer().connect(serverSide);
    await client.connect(clientSide);
    const res = await client.callTool({ name: "get_component", arguments: { name } });
    await client.close();
    return { isError: res.isError, texts: (res.content as { text: string }[]).map((c) => c.text) };
  };

  it("returns the row more people use, as armory install does", async () => {
    expect((await get("mempalace")).texts[0]).toBe("the memory note");
  });

  it("says that another component has the name, whose it is and how to ask for it", async () => {
    const { texts } = await get(" mempalace ");
    expect(texts).toHaveLength(2);
    expect(texts[1]).toContain("This is memory/mempalace (https://github.com/memory/mempalace)");
    expect(texts[1]).toContain("mcps/mempalace (https://github.com/mcps/mempalace)");
  });

  it("takes <type>/<name> as exactly that component, and then has nothing more to say", async () => {
    expect((await get("mcps/mempalace")).texts).toEqual(["the mcps note"]);
    expect((await get("memory/mempalace")).texts).toEqual(["the memory note"]);
    expect((await get("skills/mempalace")).isError).toBe(true);
  });
});
