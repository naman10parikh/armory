// restore-enrichment.mjs over a throw-away copy of the repository layout, so the real catalog is never touched.
import { test } from "node:test";
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { copyFileSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

const row = (name, source_url, eval_score = null, mentions = null) => ({ type: "hooks", name, source_url, eval_score, mentions });
const LIST = "https://github.com/o/r/blob/main/hooks/hooks.json";
const KIT = "https://github.com/o/kit";

function restore(backupRows, catalogRows) {
  const root = mkdtempSync(join(tmpdir(), "armory-restore-"));
  try {
    mkdirSync(join(root, "scripts"));
    const script = join(root, "scripts", "restore-enrichment.mjs");
    copyFileSync(new URL("./restore-enrichment.mjs", import.meta.url), script);
    const backup = join(root, "backup.json"), catalog = join(root, "catalog.json");
    writeFileSync(backup, JSON.stringify({ components: backupRows }));
    writeFileSync(catalog, JSON.stringify({ components: catalogRows }));
    execFileSync(process.execPath, [script, "--from", backup, "--apply"]);
    return JSON.parse(readFileSync(catalog, "utf8")).components.map((c) => [c.name, c.eval_score, c.mentions]);
  } finally { rmSync(root, { recursive: true, force: true }); }
}

test("restore-enrichment: a row the backup knew as untested never takes the signals of another row at the same URL", () => {
  assert.deepEqual(
    restore([row("pre-compact", LIST, 1, 5), row("session-start", LIST)], [row("pre-compact", LIST), row("session-start", LIST)]),
    [["pre-compact", 1, 5], ["session-start", null, null]]);
});

test("restore-enrichment: a row added to the same list file after the backup stays untested", () => {
  assert.deepEqual(
    restore([row("pre-compact", LIST, 1, 5)], [row("pre-compact", LIST), row("session-start", LIST)]),
    [["pre-compact", 1, 5], ["session-start", null, null]]);
});

test("restore-enrichment: a renamed row that is alone at its URL gets its own signals back", () => {
  assert.deepEqual(restore([row("kit", KIT, 1, 3)], [row("o-kit", KIT)]), [["o-kit", 1, 3]]);
});
