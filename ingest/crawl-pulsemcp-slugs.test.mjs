// Every server the PulseMCP crawl counts as written has its own file.
import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, readdirSync, rmSync } from "node:fs";
import { join } from "node:path";
import { tmpdir } from "node:os";
import { crawl } from "./crawl-pulsemcp.mjs";

test("crawl-pulsemcp: a -2 suffix never overwrites a server whose own slug ends in -2", async () => {
  const outDir = mkdtempSync(join(tmpdir(), "armory-pulse-"));
  try {
    const servers = ["acme_docs", "acme-docs", "acme-docs-2"].map((s) => ({ name: s, url: `https://www.pulsemcp.com/servers/${s}` }));
    const fetchImpl = async () => ({ ok: true, status: 200, json: async () => ({ servers, total_count: servers.length }) });
    const res = await crawl({ fetchImpl, outDir, log: () => {}, pageDelayMs: 0, maxOffset: 100 });
    assert.equal(res.written, 3);
    assert.deepEqual(readdirSync(outDir).sort(), ["acme-docs-2-2.md", "acme-docs-2.md", "acme-docs.md"]);
  } finally { rmSync(outDir, { recursive: true, force: true }); }
});
