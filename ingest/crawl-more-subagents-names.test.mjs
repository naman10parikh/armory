// The merged sub-agent crawl gives every source's agent its own file name. Zero-dep (node:test), tmp fixtures only.
import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, mkdirSync, writeFileSync, rmSync } from "node:fs";
import { join } from "node:path";
import { tmpdir } from "node:os";
import { moreSubagentsAdapter } from "./crawl-more-subagents.mjs";

test("more-subagents: the same agent name in three sources gives three file names", async () => {
  const root = mkdtempSync(join(tmpdir(), "armory-names-"));
  try {
    const agent = "---\nname: code-reviewer\ndescription: Reviews a change for bugs.\n---\nBody\n";
    for (const dir of ["dlezo", "vijay/agents/core", "hrh/agents"]) {
      mkdirSync(join(root, dir), { recursive: true });
      writeFileSync(join(root, dir, "code-reviewer.md"), agent);
    }
    const adapter = moreSubagentsAdapter({
      dlezoDir: join(root, "dlezo"), vijayDir: join(root, "vijay"), hrhDir: join(root, "hrh"),
    });
    const names = (await adapter.fetch()).map((i) => adapter.toComponent(i).frontmatter.name);
    assert.deepEqual(names, ["code-reviewer", "code-reviewer-2", "code-reviewer-3"]);
  } finally { rmSync(root, { recursive: true, force: true }); }
});
