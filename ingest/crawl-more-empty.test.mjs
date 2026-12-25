// An --apply crawl that reads nothing keeps the stubs it has and fails. Each crawler writes beside its own file, so
// the test runs copies in a tmp folder and never touches the real incoming/. Zero-dep (node:test).
import { test } from "node:test";
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { mkdtempSync, mkdirSync, writeFileSync, copyFileSync, existsSync, realpathSync, rmSync } from "node:fs";
import { join } from "node:path";
import { tmpdir } from "node:os";
import { fileURLToPath } from "node:url";

function emptyRun(script, flag, source) {
  // realpath: the crawlers compare import.meta.url with argv[1], and macOS's tmpdir is a symlink.
  const root = realpathSync(mkdtempSync(join(tmpdir(), "armory-empty-")));
  try {
    mkdirSync(join(root, "ingest"));
    for (const f of [script, "crawl.mjs", "catalog.mjs"]) {
      copyFileSync(fileURLToPath(new URL(`./${f}`, import.meta.url)), join(root, "ingest", f));
    }
    const kept = join(root, "incoming", source, "kept.md");
    mkdirSync(join(root, "incoming", source), { recursive: true });
    writeFileSync(kept, "from the last good run\n");
    mkdirSync(join(root, "clone"));
    const run = spawnSync(process.execPath, [join(root, "ingest", script), flag, join(root, "clone"), "--apply"], { encoding: "utf8" });
    assert.ok(existsSync(kept), "the last run's stub is still there");
    assert.notEqual(run.status, 0, "the run fails");
    assert.match(run.stderr, /no source files found/);
  } finally { rmSync(root, { recursive: true, force: true }); }
}

test("more-subagents: an empty clone with --apply deletes nothing and fails", () => {
  emptyRun("crawl-more-subagents.mjs", "--dlezo", "more-subagents");
});

test("more-skills: an empty clone with --apply deletes nothing and fails", () => {
  emptyRun("crawl-more-skills.mjs", "--cookbook", "more-skills-rules");
});
