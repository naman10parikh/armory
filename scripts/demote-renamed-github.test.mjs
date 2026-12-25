// demote-renamed.mjs: GitHub refusing one repository leaves its group alone; not being able to ask GitHub fails the run.
// Runs a copy of the script in a throw-away folder with a stand-in `gh`.
import { test } from "node:test";
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { copyFileSync, mkdirSync, mkdtempSync, realpathSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

function run(ghError) {
  const tmp = realpathSync(mkdtempSync(join(tmpdir(), "demote-github-")));
  try {
    const root = join(tmp, "repo"), bin = join(tmp, "bin");
    for (const d of [bin, join(root, "scripts"), join(root, "brain", "components", "mcps")]) mkdirSync(d, { recursive: true });
    copyFileSync(join(dirname(fileURLToPath(import.meta.url)), "demote-renamed.mjs"), join(root, "scripts", "demote-renamed.mjs"));
    writeFileSync(join(bin, "gh"), `#!/bin/sh\necho '${ghError}' >&2\nexit 1\n`, { mode: 0o755 });
    const components = ["old", "new"].map((name) => ({ name, type: "mcps", source_repo: `a/${name}`, source_url: `https://github.com/a/${name}`,
      stars: 100, forks: 5, pushed_at: "2026-09-01T00:00:00Z", path: `components/mcps/${name}.md` }));
    for (const c of components) writeFileSync(join(root, "brain", c.path), `---\nname: ${c.name}\ntype: mcps\n---\nbody\n`);
    writeFileSync(join(root, "catalog.json"), JSON.stringify({ components }));
    return spawnSync(process.execPath, ["scripts/demote-renamed.mjs"], { cwd: root, encoding: "utf8", env: { ...process.env, PATH: `${bin}:${process.env.PATH}` } });
  } finally {
    rmSync(tmp, { recursive: true, force: true });
  }
}

for (const [what, message] of [
  ["a gh that is not logged in", "To get started with GitHub CLI, please run: gh auth login"],
  ["the rate limit", "gh: API rate limit exceeded for installation. (HTTP 403)"],
]) {
  test(`demote-renamed: ${what} fails the run and says so`, () => {
    const r = run(message);
    assert.notEqual(r.status, 0, r.stdout);
    assert.match(r.stderr, /could not ask GitHub about a\/old/);
  });
}

for (const [what, message] of [
  ["does not find", "gh: Not Found (HTTP 404)"],
  ["refuses to show", "gh: Resource protected by organization SAML enforcement. (HTTP 403)"],
]) {
  test(`demote-renamed: a repository GitHub ${what} still leaves the group alone`, () => {
    const r = run(message);
    assert.equal(r.status, 0, r.stderr);
    assert.match(r.stdout, /1 groups left alone/);
  });
}
