// demote-same-repo.mjs folds a note that is not in git yet. Runs a copy of the script in a throw-away repository.
import { test } from "node:test";
import assert from "node:assert/strict";
import { execFileSync, spawnSync } from "node:child_process";
import { copyFileSync, existsSync, mkdirSync, mkdtempSync, readFileSync, realpathSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const REPO = join(dirname(fileURLToPath(import.meta.url)), "..");

test("demote-same-repo: a note a crawl has just written, not yet in git, is folded like any other", () => {
  const root = realpathSync(mkdtempSync(join(tmpdir(), "demote-untracked-")));
  try {
    for (const f of ["scripts/demote-same-repo.mjs", "lib/rank.mjs", "lib/same-component.mjs"]) {
      mkdirSync(dirname(join(root, f)), { recursive: true });
      copyFileSync(join(REPO, f), join(root, f));
    }
    for (const d of ["web/src/data", "brain/components/mcps"]) mkdirSync(join(root, d), { recursive: true });
    writeFileSync(join(root, "web/src/data/stack.json"), JSON.stringify({ components: [] }));
    const row = (name, branch) => ({ name, type: "mcps", source_url: `https://github.com/o/servers/tree/${branch}/src/everything`, path: `components/mcps/${name}.md` });
    const rows = [row("everything", "main"), row("everything-new", "HEAD")];
    writeFileSync(join(root, "catalog.json"), JSON.stringify({ components: rows }));
    const write = (r) => writeFileSync(join(root, "brain", r.path), `---\nname: ${r.name}\ntype: mcps\n---\nbody\n`);
    write(rows[0]);
    execFileSync("git", ["init", "-q"], { cwd: root });
    execFileSync("git", ["add", "-A"], { cwd: root });
    write(rows[1]); // written after the add, so git does not know it
    const r = spawnSync(process.execPath, ["scripts/demote-same-repo.mjs", "--apply"], { cwd: root, encoding: "utf8" });
    assert.equal(r.status, 0, r.stderr);
    assert.ok(existsSync(join(root, "brain", rows[0].path)), "the kept note stays");
    assert.ok(!existsSync(join(root, "brain", rows[1].path)), "the other note left the catalog walk");
    assert.match(readFileSync(join(root, "brain/lookup/duplicates/mcps/everything-new.md"), "utf8"), /^folded_into: mcps\/everything$/m);
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});
