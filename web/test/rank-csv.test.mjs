// GET /api/rank.csv takes the same filters as /api/rank, and the leaderboard's Export link passes each one it shows.
// Node strips the TypeScript: run with Node 22.6 or newer and --experimental-strip-types, or plain node from 23.6.
import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { register } from "node:module";
import { tmpdir } from "node:os";
import { join } from "node:path";

register("./resolve-ts.mjs", import.meta.url);
const { GET } = await import("../src/app/api/rank.csv/route.ts");

// The route reads the catalog from the working directory.
const dir = mkdtempSync(join(tmpdir(), "armory-rank-csv-"));
writeFileSync(join(dir, "catalog.json"), JSON.stringify({ components: [
  { name: "ledger", type: "mcps", description: "Stripe invoices and accounting", stars: 10, source_url: "https://github.com/a/ledger" },
  { name: "ward", type: "mcps", description: "Hospital and clinical records", stars: 20, source_url: "https://github.com/a/ward" },
] }));
process.chdir(dir);

test("rank.csv: ?vertical= lists only that vertical's rows", async () => {
  const res = GET(new Request("https://armory.test/api/rank.csv?vertical=finance"));
  const names = (await res.text()).split("\n").slice(1).map((l) => l.split(",")[1]);
  assert.deepEqual(names, ["ledger"]);
});

test("leaderboard: the Export link carries the vertical filter", () => {
  const src = readFileSync(new URL("../src/app/leaderboard/page.tsx", import.meta.url), "utf8");
  const link = src.slice(src.indexOf("/api/rank.csv?"), src.indexOf("}).toString()"));
  assert.match(link, /vertical: v\.vertical/);
});
