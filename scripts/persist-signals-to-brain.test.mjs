// persist-signals-to-brain.mjs over a throw-away copy of the repository layout, so the real brain is never touched.
import { test } from "node:test";
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { copyFileSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

test("persist-signals: a signal goes into the frontmatter, and a body line that looks like one is left alone", () => {
  const root = mkdtempSync(join(tmpdir(), "armory-persist-"));
  try {
    mkdirSync(join(root, "scripts"));
    mkdirSync(join(root, "brain", "components", "mcps"), { recursive: true });
    const script = join(root, "scripts", "persist-signals-to-brain.mjs");
    copyFileSync(new URL("./persist-signals-to-brain.mjs", import.meta.url), script);
    const note = join(root, "brain", "components", "mcps", "kit.md");
    const body = "---\n## Notes\nforks: open a pull request from your own\n";
    writeFileSync(note, `---\nname: kit\nstars: 1\n${body}`);
    writeFileSync(join(root, "catalog.json"), JSON.stringify({ components: [{ name: "kit", path: "components/mcps/kit.md", stars: 7, forks: 42 }] }));
    execFileSync(process.execPath, [script, "--apply"]);
    assert.equal(readFileSync(note, "utf8"), `---\nname: kit\nstars: 7\nforks: 42\n${body}`);
  } finally { rmSync(root, { recursive: true, force: true }); }
});
