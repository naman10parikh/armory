// deploy-prod.sh: an option it does not know deploys nothing. Runs a copy of the script in a throw-away repository
// with a stand-in `vercel` that only records that it was called.
import { test } from "node:test";
import assert from "node:assert/strict";
import { execFileSync, spawnSync } from "node:child_process";
import { copyFileSync, existsSync, mkdirSync, mkdtempSync, realpathSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

test("deploy-prod: a mistyped or unknown option stops before Vercel is called", () => {
  const tmp = realpathSync(mkdtempSync(join(tmpdir(), "deploy-options-")));
  try {
    const root = join(tmp, "repo"), bin = join(tmp, "bin"), called = join(tmp, "called");
    for (const d of [join(root, "scripts"), join(root, "web", "scripts"), join(root, "web", ".vercel"), bin]) mkdirSync(d, { recursive: true });
    copyFileSync(join(dirname(fileURLToPath(import.meta.url)), "deploy-prod.sh"), join(root, "scripts", "deploy-prod.sh"));
    writeFileSync(join(root, "web", "scripts", "copy-data.mjs"), "");
    writeFileSync(join(bin, "vercel"), "#!/bin/sh\necho \"$@\" >> \"$CALLED\"\nexit 1\n", { mode: 0o755 });
    const env = {
      ...process.env, PATH: `${bin}:${process.env.PATH}`, CALLED: called, GIT_CONFIG_GLOBAL: "/dev/null", GIT_CONFIG_NOSYSTEM: "1",
      GIT_AUTHOR_NAME: "t", GIT_AUTHOR_EMAIL: "t@example.com", GIT_COMMITTER_NAME: "t", GIT_COMMITTER_EMAIL: "t@example.com",
    };
    for (const args of [["init", "-q"], ["add", "-A"], ["commit", "-q", "-m", "start"]]) execFileSync("git", args, { cwd: root, env });
    for (const args of [["--noalias"], ["--help"], ["--no-alias", "extra"]]) {
      const r = spawnSync("bash", ["scripts/deploy-prod.sh", ...args], { cwd: root, env, encoding: "utf8" });
      assert.equal(r.status, 2, `${args.join(" ")}: ${r.stdout}${r.stderr}`);
      assert.match(r.stderr, /usage:/);
    }
    assert.ok(!existsSync(called), "vercel was called");
    // The one option it knows still reaches Vercel, without --prod.
    spawnSync("bash", ["scripts/deploy-prod.sh", "--no-alias"], { cwd: root, env, encoding: "utf8" });
    assert.ok(existsSync(called), "--no-alias still deploys a preview");
  } finally {
    rmSync(tmp, { recursive: true, force: true });
  }
});
