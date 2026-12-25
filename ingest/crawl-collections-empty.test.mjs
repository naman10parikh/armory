// crawl-collections.mjs: a source folder that is not there fails the run and leaves the staged stubs alone.
// Zero-dep (node:test), over a throwaway folder.
import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, mkdirSync, writeFileSync, existsSync, rmSync } from "node:fs";
import { join } from "node:path";
import { tmpdir } from "node:os";
import { runCollection, cursorRulesAdapter, hooksAdapter } from "./crawl-collections.mjs";

test("collections: a missing source folder fails before the staged stubs are cleared", async () => {
  const root = mkdtempSync(join(tmpdir(), "armory-empty-"));
  try {
    const outDir = join(root, "incoming");
    const staged = join(outDir, "cursor-rules", "react.md");
    mkdirSync(join(outDir, "cursor-rules"), { recursive: true });
    writeFileSync(staged, "staged");
    const adapter = cursorRulesAdapter({ repoDir: join(root, "not-cloned") });
    await assert.rejects(runCollection(adapter, { dryRun: false, outDir, log: () => {} }), /no source files found/);
    assert.ok(existsSync(staged), "the staged stub is still there");

    // Two hooks sources, one of them missing: the good one must not hide it.
    const decider = join(root, "decider");
    mkdirSync(join(decider, "hooks"), { recursive: true });
    writeFileSync(join(decider, "hooks", "check-length.py"), "");
    const stagedHook = join(outDir, "cc-hooks", "stop.md");
    mkdirSync(join(outDir, "cc-hooks"), { recursive: true });
    writeFileSync(stagedHook, "staged");
    const hooks = hooksAdapter({ dislerDir: join(root, "not-cloned"), deciderDir: decider });
    await assert.rejects(runCollection(hooks, { dryRun: false, outDir, log: () => {} }), /no source files found for disler/);
    assert.ok(existsSync(stagedHook), "the staged hook is still there");
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});
