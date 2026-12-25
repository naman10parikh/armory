// The PulseMCP crawl keeps the last crawl's stubs when the registry returns no servers.
import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, writeFileSync, existsSync, rmSync } from "node:fs";
import { join } from "node:path";
import { tmpdir } from "node:os";
import { crawl } from "./crawl-pulsemcp.mjs";

const answer = (servers) => async () => ({ ok: true, status: 200, json: async () => ({ servers, total_count: servers.length }) });

test("crawl-pulsemcp: a crawl that gets no servers keeps the earlier stubs; one that gets servers replaces them", async () => {
  const outDir = mkdtempSync(join(tmpdir(), "armory-pulse-"));
  try {
    const earlier = join(outDir, "earlier.md");
    writeFileSync(earlier, "stub from the last crawl\n");
    const opts = { outDir, log: () => {}, pageDelayMs: 0, maxOffset: 100 };

    const none = await crawl({ ...opts, fetchImpl: answer([]) });
    assert.equal(none.written, 0);
    assert.ok(existsSync(earlier), "the last crawl is still there");

    const one = await crawl({ ...opts, fetchImpl: answer([{ name: "Acme", url: "https://www.pulsemcp.com/servers/acme" }]) });
    assert.equal(one.written, 1);
    assert.ok(existsSync(join(outDir, "acme.md")));
    assert.ok(!existsSync(earlier), "a real crawl still resets the folder");
  } finally { rmSync(outDir, { recursive: true, force: true }); }
});
