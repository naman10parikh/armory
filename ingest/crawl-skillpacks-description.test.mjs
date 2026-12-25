// A block description in a SKILL.md reaches the stub whole. Zero-dep (node:test); dry run over a tmp fixture.
import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, mkdirSync, writeFileSync, rmSync } from "node:fs";
import { join } from "node:path";
import { tmpdir } from "node:os";
import { runSkillPacks } from "./crawl-skillpacks.mjs";

test("skillpacks: a block description is read from the lines below the key", async () => {
  const root = mkdtempSync(join(tmpdir(), "armory-sp-"));
  try {
    const dir = join(root, "skills", "pdf-forms");
    mkdirSync(dir, { recursive: true });
    for (const mark of [">", ">-", "|"]) {
      writeFileSync(join(dir, "SKILL.md"),
        `---\nname: pdf-forms\ndescription: ${mark}\n  Fill in PDF forms.\n  Use when a form needs answers.\nlicense: MIT\n---\n# PDF forms\n`);
      const { written } = await runSkillPacks({ anthropicDir: root, dryRun: true, log: () => {} });
      assert.equal(written[0].frontmatter.description, "Fill in PDF forms. Use when a form needs answers.", mark);
    }
  } finally { rmSync(root, { recursive: true, force: true }); }
});
