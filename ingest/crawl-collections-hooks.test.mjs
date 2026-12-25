// crawl-collections.mjs: a hooks source that was not passed adds nothing, whatever the current folder holds.
// Zero-dep (node:test), over a throwaway folder.
import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, mkdirSync, writeFileSync, rmSync } from "node:fs";
import { join } from "node:path";
import { tmpdir } from "node:os";
import { hooksAdapter } from "./crawl-collections.mjs";

test("collections: hooks in the current folder are never credited to a source that was not passed", async () => {
  const root = mkdtempSync(join(tmpdir(), "armory-hooks-"));
  const cwd = process.cwd();
  try {
    const here = join(root, "here"), disler = join(root, "disler"), decider = join(root, "decider");
    for (const dir of [join(here, ".claude", "hooks"), join(here, "hooks"), join(disler, ".claude", "hooks"), join(decider, "hooks")]) {
      mkdirSync(dir, { recursive: true });
    }
    writeFileSync(join(here, ".claude", "hooks", "our-own.py"), '"""Ours."""\n');
    writeFileSync(join(here, "hooks", "our-own.py"), '"""Ours."""\n');
    writeFileSync(join(disler, ".claude", "hooks", "stop.py"), '"""Stop."""\n');
    writeFileSync(join(decider, "hooks", "check-length.py"), '"""Length."""\n');
    process.chdir(here);
    const paths = async (dirs) => (await hooksAdapter(dirs).fetch()).map((i) => `${i.owner}:${i.relPath}`);
    assert.deepEqual(await paths({ dislerDir: "", deciderDir: decider }), ["decider:hooks/check-length.py"]);
    assert.deepEqual(await paths({ dislerDir: disler, deciderDir: "" }), ["disler:.claude/hooks/stop.py"]);
  } finally {
    process.chdir(cwd);
    rmSync(root, { recursive: true, force: true });
  }
});
