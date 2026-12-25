// The mcp-galaxy crawler's servers.ts reader (ingest/crawl-galaxy.mjs), over a throwaway tmp repo.
import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, mkdirSync, writeFileSync, rmSync } from "node:fs";
import { join } from "node:path";
import { tmpdir } from "node:os";
import { galaxyAdapter } from "./crawl-galaxy.mjs";

test("galaxy: a quote mark inside a string does not cut the name or the description", async () => {
  const repoDir = mkdtempSync(join(tmpdir(), "armory-galaxy-"));
  try {
    mkdirSync(join(repoDir, "src", "data"), { recursive: true });
    writeFileSync(join(repoDir, "src", "data", "servers.ts"), [
      "export const servers: MCPServer[] = [",
      `  { id: "stripe", name: "Stripe", description: "Reads Stripe's invoices and refunds.", repoUrl: "https://github.com/a/stripe", tags: ["billing"] },`,
      String.raw`  { id: 'notes', name: 'Ann\'s Notes', description: 'Searches "daily" notes.', repoUrl: 'https://github.com/a/notes', tags: ['notes'] },`,
      "];",
      "",
    ].join("\n"));
    const adapter = galaxyAdapter({ repoDir });
    const [stripe, notes] = await adapter.fetch();
    assert.equal(adapter.toComponent(stripe).frontmatter.description, "Reads Stripe's invoices and refunds.");
    assert.equal(stripe.repoUrl, "https://github.com/a/stripe");
    assert.equal(notes.name, "Ann's Notes");
    assert.equal(notes.description, 'Searches "daily" notes.');
  } finally { rmSync(repoDir, { recursive: true, force: true }); }
});
