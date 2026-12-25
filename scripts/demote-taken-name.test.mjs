// demote-clones and demote-renamed: a duplicate whose parked name is taken is still moved, and the note parked
// earlier is left as it was. Runs copies of the scripts in a throw-away repository, with a stand-in `gh`.
import { test } from "node:test";
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { copyFileSync, existsSync, mkdirSync, mkdtempSync, readFileSync, realpathSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const HERE = dirname(fileURLToPath(import.meta.url));
const EARLIER = "---\nname: earlier\n---\nParked by an earlier run.\n";

// Runs `script --apply` over `rows`, with the note of `dup` already parked once. Returns what is on disk after.
// With `untracked`, git does not know the note of `dup` yet, as when the nightly run has just promoted it.
function apply(script, rows, dup, untracked = false) {
  const tmp = realpathSync(mkdtempSync(join(tmpdir(), "demote-")));
  try {
    const root = join(tmp, "repo"), bin = join(tmp, "bin");
    const put = (path, text) => { mkdirSync(dirname(join(root, path)), { recursive: true }); writeFileSync(join(root, path), text); };
    const components = rows.map((r) => ({ type: "mcps", description: "The same words.", path: `components/mcps/${r.name}.md`, ...r }));
    for (const c of components) put(`brain/${c.path}`, `---\nname: ${c.name}\n---\nBody.\n`);
    put("catalog.json", JSON.stringify({ components }));
    put(`brain/lookup/duplicates/mcps/${dup}.md`, EARLIER);
    mkdirSync(join(root, "scripts"));
    copyFileSync(join(HERE, script), join(root, "scripts", script));
    mkdirSync(bin);
    writeFileSync(join(bin, "gh"), "#!/bin/sh\necho new/tool\n", { mode: 0o755 });
    const opts = { cwd: root, encoding: "utf8", env: { ...process.env, PATH: `${bin}:${process.env.PATH}` } };
    execFileSync("git", ["init", "-q"], opts);
    execFileSync("git", ["add", "-A"], opts);
    if (untracked) execFileSync("git", ["rm", "-q", "--cached", "--", `brain/components/mcps/${dup}.md`], opts);
    execFileSync(process.execPath, [join("scripts", script), "--apply"], opts);
    const parked = join(root, "brain", "lookup", "duplicates", "mcps");
    return {
      stillListed: existsSync(join(root, "brain", "components", "mcps", `${dup}.md`)),
      earlier: readFileSync(join(parked, `${dup}.md`), "utf8"),
      moved: existsSync(join(parked, `${dup}--2.md`)),
    };
  } finally {
    rmSync(tmp, { recursive: true, force: true });
  }
}

test("demote-clones: a clone whose parked name is taken is moved under a free name", () => {
  const url = "https://github.com/o/foo";
  assert.deepEqual(apply("demote-clones.mjs", [{ name: "foo", source_url: url }, { name: "foo-2", source_url: url }], "foo-2"),
    { stillListed: false, earlier: EARLIER, moved: true });
});

test("demote-renamed: a row whose parked name is taken is moved under a free name", () => {
  const row = (name, repo) => ({ name, source_repo: repo, source_url: `https://github.com/${repo}`, stars: 100, forks: 5, pushed_at: "2026-12-01T00:00:00Z" });
  for (const untracked of [false, true]) assert.deepEqual(apply("demote-renamed.mjs", [row("new-tool", "new/tool"), row("old-tool", "old/tool")], "old-tool", untracked),
    { stillListed: false, earlier: EARLIER, moved: true });
});
