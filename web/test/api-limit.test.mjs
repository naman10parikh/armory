// /api/rank and /api/search cap their rows whatever `limit` says: -1 used to list all but the last row.
// Node strips the TypeScript: run with Node 22.6 or newer and --experimental-strip-types, or plain node from 23.6.
import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, writeFileSync } from "node:fs";
import { register } from "node:module";
import { tmpdir } from "node:os";
import { join } from "node:path";

// The routes need two things only the site's build resolves: next/server, and a JSON import without an attribute.
// This hook stands in for both, and resolve-ts.mjs resolves the rest.
const js = (code) => `data:text/javascript,${encodeURIComponent(code)}`;
const STUBS = {
  "next/server": js("export const NextResponse = { json: (body) => Response.json(body) };"),
  "@/data/install-check.json": js("export default { rows: {}, named_files: {} };"),
};
register("./resolve-ts.mjs", import.meta.url);
register(js(`const STUBS = ${JSON.stringify(STUBS)};
export async function resolve(specifier, context, next) {
  return STUBS[specifier] ? { url: STUBS[specifier], shortCircuit: true } : next(specifier, context);
}`));
const rank = await import("../src/app/api/rank/route.ts");
const search = await import("../src/app/api/search/route.ts");

// The routes read the catalog from the working directory.
const dir = mkdtempSync(join(tmpdir(), "armory-api-limit-"));
writeFileSync(join(dir, "catalog.json"), JSON.stringify({ components: ["one", "two", "three"].map((name, i) => ({
  name, type: "mcps", description: "A widget helper", stars: 10 + i, source_url: `https://github.com/a/${name}`,
})) }));
process.chdir(dir);

for (const [name, route, query] of [["rank", rank, "?"], ["search", search, "?q=widget&"]]) {
  test(`/api/${name}: a negative limit is read as the smallest one, not as "all but"`, async () => {
    const count = async (limit) => (await route.GET(new Request(`https://armory.test/api/${name}${query}limit=${limit}`)).json()).items.length;
    assert.equal(await count(-1), 1);
    assert.equal(await count(2), 2, "a normal limit still holds");
  });
}
