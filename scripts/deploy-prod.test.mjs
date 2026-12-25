// deploy-prod.sh: a deploy that fails before it has a link says why. Runs a copy of the script in a throw-away
// repository with a stand-in `vercel`; nothing is deployed.
import { test } from "node:test";
import assert from "node:assert/strict";
import { execFileSync, spawnSync } from "node:child_process";
import { copyFileSync, mkdirSync, mkdtempSync, realpathSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

test("deploy-prod: a deploy with no deployment link prints Vercel's own error and exits 1", () => {
  const tmp = realpathSync(mkdtempSync(join(tmpdir(), "deploy-prod-")));
  try {
    const root = join(tmp, "repo"), bin = join(tmp, "bin");
    for (const d of [join(root, "scripts"), join(root, "web", "scripts"), join(root, "web", ".vercel"), bin]) mkdirSync(d, { recursive: true });
    copyFileSync(join(dirname(fileURLToPath(import.meta.url)), "deploy-prod.sh"), join(root, "scripts", "deploy-prod.sh"));
    writeFileSync(join(root, "web", "scripts", "copy-data.mjs"), "");
    writeFileSync(join(bin, "vercel"), "#!/bin/sh\necho 'Error: the stand-in login has expired' >&2\nexit 1\n", { mode: 0o755 });
    const env = {
      ...process.env, PATH: `${bin}:${process.env.PATH}`, GIT_CONFIG_GLOBAL: "/dev/null", GIT_CONFIG_NOSYSTEM: "1",
      GIT_AUTHOR_NAME: "t", GIT_AUTHOR_EMAIL: "t@example.com", GIT_COMMITTER_NAME: "t", GIT_COMMITTER_EMAIL: "t@example.com",
    };
    for (const args of [["init", "-q"], ["add", "-A"], ["commit", "-q", "-m", "start"]]) execFileSync("git", args, { cwd: root, env });
    const r = spawnSync("bash", ["scripts/deploy-prod.sh", "--no-alias"], { cwd: root, env, encoding: "utf8" });
    assert.equal(r.status, 1, r.stderr);
    assert.match(r.stdout, /deploy failed:/);
    assert.match(r.stdout, /the stand-in login has expired/);
  } finally {
    rmSync(tmp, { recursive: true, force: true });
  }
});
