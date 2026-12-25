// A curated crawler run from a path with a space, or through a symlink, must still write its stubs.
// It used to skip main() and exit 0 with nothing written. Works on copies in a tmp folder.
import { test } from "node:test";
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { copyFileSync, existsSync, mkdirSync, mkdtempSync, readdirSync, rmSync, symlinkSync } from "node:fs";
import { join, dirname } from "node:path";
import { tmpdir } from "node:os";
import { fileURLToPath } from "node:url";

const HERE = dirname(fileURLToPath(import.meta.url));

for (const source of ["training", "vectordb", "voice", "websearch"]) {
  test(`crawl-${source} --apply writes stubs from a path with a space and through a symlink`, () => {
    const root = mkdtempSync(join(tmpdir(), "armory-cli-"));
    try {
      const repo = join(root, "my armory");
      const link = join(root, "link");
      const incoming = join(repo, "incoming");
      mkdirSync(join(repo, "ingest"), { recursive: true });
      for (const f of [`crawl-${source}.mjs`, "crawl.mjs", "catalog.mjs"]) copyFileSync(join(HERE, f), join(repo, "ingest", f));
      symlinkSync(repo, link, "dir");
      for (const base of [repo, link]) {
        rmSync(incoming, { recursive: true, force: true });
        const r = spawnSync(process.execPath, [join(base, "ingest", `crawl-${source}.mjs`), "--apply"], { encoding: "utf8" });
        assert.equal(r.status, 0, r.stderr);
        const out = join(incoming, source);
        assert.ok(existsSync(out) && readdirSync(out).length > 0, `stubs written when run from ${base}`);
      }
    } finally { rmSync(root, { recursive: true, force: true }); }
  });
}
