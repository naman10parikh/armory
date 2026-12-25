// A Smithery display name that cannot be a slug falls back to the qualified name. Zero-dep (node:test).
// Runs the crawler's dry run in a child process with fetch stubbed: no network, no files written.
import { test } from "node:test";
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";

const SCRIPT = fileURLToPath(new URL("./crawl-smithery.mjs", import.meta.url));

function dryRun(server) {
  const page = JSON.stringify({ pagination: { totalPages: 1 }, servers: [server] });
  const stub = `globalThis.fetch = async () => ({ ok: true, json: async () => (${page}) });`;
  return spawnSync(process.execPath, ["--import", `data:text/javascript,${encodeURIComponent(stub)}`, SCRIPT], { encoding: "utf8" });
}

test("smithery: a display name of digits only does not stop the crawl", () => {
  const res = dryRun({ displayName: "2048", qualifiedName: "@acme/game-2048", description: "Play the 2048 puzzle" });
  assert.equal(res.status, 0, res.stderr);
  assert.match(res.stdout, /sample: acme-game-2048$/m);
});

test("smithery: a display name with no Latin letters takes the qualified name, not untitled", () => {
  const res = dryRun({ displayName: "高德地图", qualifiedName: "@amap/amap-maps", description: "Maps and routes" });
  assert.equal(res.status, 0, res.stderr);
  assert.match(res.stdout, /sample: amap-amap-maps$/m);
});
