// A skill's source URL is its path in the repository, however the clone's path was typed. Zero-dep (node:test).
import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, mkdirSync, writeFileSync, rmSync } from "node:fs";
import { join } from "node:path";
import { tmpdir } from "node:os";
import { cookbookAdapter } from "./crawl-more-skills.mjs";

test("more-skills: a trailing slash on --cookbook does not put the local path in source_url", async () => {
  const root = mkdtempSync(join(tmpdir(), "armory-path-"));
  try {
    mkdirSync(join(root, "skills", "pdf"), { recursive: true });
    writeFileSync(join(root, "skills", "pdf", "SKILL.md"), "---\nname: pdf\ndescription: Reads and fills PDF forms.\n---\nBody\n");
    for (const repoDir of [root, `${root}/`]) {
      const adapter = cookbookAdapter({ repoDir });
      const [item] = await adapter.fetch();
      const { frontmatter } = adapter.toComponent(item);
      assert.equal(frontmatter.source_url, "https://github.com/anthropics/claude-cookbook/blob/main/skills/pdf/SKILL.md");
      assert.deepEqual(frontmatter.tags, ["claude-cookbook", "skills", "skills"]);
    }
  } finally { rmSync(root, { recursive: true, force: true }); }
});
