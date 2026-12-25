// crawl-community.mjs reads a description as YAML text: no quote marks or block markers left in it.
// Zero-dep (node:test), over a throwaway source tree.
import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, mkdirSync, writeFileSync, rmSync } from "node:fs";
import { join } from "node:path";
import { tmpdir } from "node:os";

test("community: a quoted or >- description is stored without its YAML syntax", async () => {
  const src = mkdtempSync(join(tmpdir(), "armory-ecc-"));
  const before = process.env.ECC_SRC;
  const skill = (name, description) => {
    mkdirSync(join(src, "skills", name), { recursive: true });
    writeFileSync(join(src, "skills", name, "SKILL.md"), `---\nname: ${name}\ndescription: ${description}\norigin: ECC\n---\nbody\n`);
  };
  try {
    skill("double", '"Use when a \\"flaky\\" test fails."');
    skill("single", "'Use when it''s late.'");
    skill("wrapped", '"Use when a line\n  wraps."');
    skill("stripped", ">-\n  Use when folded.");
    skill("plain", "Use when plain,\n  on two lines.");
    skill("block", '>\n  "Fix it" and "ship it"');
    process.env.ECC_SRC = src; // read once, when the module loads
    const { extractSkills } = await import("./crawl-community.mjs");
    const got = Object.fromEntries(extractSkills().map((s) => [s.frontmatter.name, s.frontmatter.description]));
    assert.deepEqual(got, {
      double: 'Use when a "flaky" test fails.',
      single: "Use when it's late.",
      wrapped: "Use when a line wraps.",
      stripped: "Use when folded.",
      plain: "Use when plain, on two lines.",
      block: '"Fix it" and "ship it"',
    });
  } finally {
    if (before === undefined) delete process.env.ECC_SRC; else process.env.ECC_SRC = before;
    rmSync(src, { recursive: true, force: true });
  }
});
