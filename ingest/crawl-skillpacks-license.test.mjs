// A skill keeps the license its SKILL.md states. Zero-dep (node:test); dry run over a tmp fixture.
import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, mkdirSync, writeFileSync, rmSync } from "node:fs";
import { join } from "node:path";
import { tmpdir } from "node:os";
import { runSkillPacks } from "./crawl-skillpacks.mjs";

test("skillpacks: a version keeps its dot, and only the word MIT is MIT", async () => {
  const root = mkdtempSync(join(tmpdir(), "armory-sp-"));
  try {
    const dir = join(root, "skills", "demo");
    mkdirSync(dir, { recursive: true });
    const licenseOf = async (license) => {
      writeFileSync(join(dir, "SKILL.md"), `---\nname: demo\ndescription: A demo skill\nlicense: ${license}\n---\n# Demo\n`);
      const { written } = await runSkillPacks({ anthropicDir: root, dryRun: true, log: () => {} });
      return written[0].frontmatter.license;
    };
    assert.equal(await licenseOf("Apache-2.0"), "Apache-2.0");
    assert.equal(await licenseOf("Limited use only. See LICENSE.txt"), "Limited use only");
    assert.equal(await licenseOf("MIT License"), "MIT");
    assert.equal(await licenseOf("Complete terms in LICENSE.txt"), "Complete terms in LICENSE", "unchanged");
  } finally { rmSync(root, { recursive: true, force: true }); }
});
