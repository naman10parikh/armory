// The Glama crawler (ingest/crawl-glama.mjs), run as a dry run with a stubbed fetch: no network, no files written.
import { test } from "node:test";
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";

const SCRIPT = fileURLToPath(new URL("./crawl-glama.mjs", import.meta.url));

function dryRun(servers) {
  const page = JSON.stringify({ servers, pageInfo: { hasNextPage: false, endCursor: null } });
  const stub = `globalThis.fetch = async () => new Response(${JSON.stringify(page)}, { status: 200 });`;
  return spawnSync(process.execPath, ["--import", `data:text/javascript,${encodeURIComponent(stub)}`, SCRIPT], { encoding: "utf8" });
}

test("glama: a server named with digits only, true or null does not stop the crawl", () => {
  for (const [name, slug] of [["12306", "12306-mcp"], ["true", "true-mcp"], ["Null", "null-mcp"]]) {
    const run = dryRun([
      { id: "a", name, description: "Looks up train tickets and timetables." },
      { id: "b", name: "Weather", description: "Forecasts for any city in the world." },
    ]);
    assert.equal(run.status, 0, run.stderr);
    assert.match(run.stdout, /glama: 2 stub\(s\)/, "the server after it is kept");
    assert.ok(run.stdout.includes(`[glama] sample: ${slug}\n`), run.stdout);
  }
});
