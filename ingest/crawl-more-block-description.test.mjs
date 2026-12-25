// A description written as a YAML block keeps its text. Zero-dep (node:test), tmp fixtures only.
import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, mkdirSync, writeFileSync, rmSync } from "node:fs";
import { join } from "node:path";
import { tmpdir } from "node:os";
import { cookbookAdapter } from "./crawl-more-skills.mjs";
import { dlezoAdapter } from "./crawl-more-subagents.mjs";

const note = (marker) =>
  `---\nname: pdf\ndescription: ${marker}\n  Reads PDF forms\n  and fills them in.\nlicense: MIT\n---\nSome other body text.\n`;

test("more-skills and more-subagents: a block description is read whole, and stops at the next key", async () => {
  const root = mkdtempSync(join(tmpdir(), "armory-block-"));
  try {
    mkdirSync(join(root, "cookbook", "skills", "pdf"), { recursive: true });
    mkdirSync(join(root, "dlezo"));
    for (const marker of [">", ">-", "|"]) {
      writeFileSync(join(root, "cookbook", "skills", "pdf", "SKILL.md"), note(marker));
      writeFileSync(join(root, "dlezo", "pdf.md"), note(marker));
      for (const adapter of [cookbookAdapter({ repoDir: join(root, "cookbook") }), dlezoAdapter({ repoDir: join(root, "dlezo") })]) {
        const [item] = await adapter.fetch();
        assert.equal(adapter.toComponent(item).frontmatter.description, "Reads PDF forms and fills them in.", marker);
      }
    }
  } finally { rmSync(root, { recursive: true, force: true }); }
});
