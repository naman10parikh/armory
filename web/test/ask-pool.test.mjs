// Ask (web/src/lib/ask-core.ts) keeps the rows that match the most words of the request in front, even when a row that
// matches one word scores higher because the word is in its name and tags. It runs a copy of src/lib beside the root's
// engine and a small catalog, with a stub for installable.ts, whose JSON import only the bundler resolves. Node strips
// the TypeScript: run with Node 22.6 or newer and --experimental-strip-types, or plain node from 23.6.
import { test } from "node:test";
import assert from "node:assert/strict";
import { copyFileSync, cpSync, mkdirSync, mkdtempSync, writeFileSync } from "node:fs";
import { register } from "node:module";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

register("./resolve-ts.mjs", import.meta.url);
const from = (path) => fileURLToPath(new URL(path, import.meta.url));
const dir = mkdtempSync(join(tmpdir(), "armory-ask-pool-"));
const lib = join(dir, "web", "src", "lib");
cpSync(from("../src/lib"), lib, { recursive: true }); // the whole folder, so a new import in ask-core.ts is there too
writeFileSync(join(lib, "installable.ts"), "export const isInstallable = () => false;\n");
mkdirSync(join(dir, "web", "lib"), { recursive: true });
copyFileSync(from("../../lib/rank.mjs"), join(dir, "web", "lib", "rank.mjs"));

const popular = (name, stars) => ({
  name, type: "mcps", description: "Backup for photos.", tags: [], stars, source_url: `https://github.com/acme/${name}`,
});
writeFileSync(join(dir, "catalog.json"), JSON.stringify({
  components: [
    { name: "postgres", type: "mcps", description: "Postgres queries.", tags: ["postgres"], source_url: "https://github.com/acme/postgres" },
    { name: "dump-keeper", type: "mcps", description: "Backup for postgres databases.", tags: [], source_url: "https://github.com/acme/dump-keeper" },
    popular("album-one", 50000), popular("album-two", 40000), popular("album-three", 30000),
  ],
}));
process.chdir(dir); // catalog-file.ts reads the catalog from the working directory
delete process.env.GEMINI_API_KEY; // the keyword path: no network
const { askCatalog } = await import(pathToFileURL(join(lib, "ask-core.ts")).href);

test("ask: a row that matches both words comes before popular rows that match one", async () => {
  const { items } = await askCatalog("postgres backup", 3);
  assert.equal(items[0]?.name, "dump-keeper", items.map((i) => i.name).join(", "));
});
