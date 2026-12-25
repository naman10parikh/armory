// deploy-prod.sh: two deploys at once each follow their own deployment. Runs copies of the script in throw-away
// repositories with a stand-in `vercel`; nothing is deployed.
import { test } from "node:test";
import assert from "node:assert/strict";
import { execFile, execFileSync } from "node:child_process";
import { copyFileSync, mkdirSync, mkdtempSync, realpathSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

// `deploy` prints this run's link, then waits until the other run has printed its own. `inspect` ends the run.
const VERCEL = `#!/bin/sh
if [ "$1" = deploy ]; then
  echo "https://armory-$RUN-darwain.vercel.app"
  touch "$MEET/$RUN"
  i=0
  while [ ! -e "$MEET/$OTHER" ] && [ $i -lt 200 ]; do sleep 0.1; i=$((i+1)); done
  exit 0
fi
echo "status  Error"
`;

test("deploy-prod: two deploys at once each read their own deployment link", async () => {
  const tmp = realpathSync(mkdtempSync(join(tmpdir(), "deploy-overlap-")));
  try {
    const bin = join(tmp, "bin"), meet = join(tmp, "meet");
    for (const d of [bin, meet]) mkdirSync(d);
    writeFileSync(join(bin, "vercel"), VERCEL, { mode: 0o755 });
    const env = {
      ...process.env, PATH: `${bin}:${process.env.PATH}`, MEET: meet, GIT_CONFIG_GLOBAL: "/dev/null", GIT_CONFIG_NOSYSTEM: "1",
      GIT_AUTHOR_NAME: "t", GIT_AUTHOR_EMAIL: "t@example.com", GIT_COMMITTER_NAME: "t", GIT_COMMITTER_EMAIL: "t@example.com",
    };
    const deploy = (run, other) => {
      const root = join(tmp, run);
      for (const d of [join(root, "scripts"), join(root, "web", "scripts"), join(root, "web", ".vercel")]) mkdirSync(d, { recursive: true });
      copyFileSync(join(dirname(fileURLToPath(import.meta.url)), "deploy-prod.sh"), join(root, "scripts", "deploy-prod.sh"));
      writeFileSync(join(root, "web", "scripts", "copy-data.mjs"), "");
      for (const args of [["init", "-q"], ["add", "-A"], ["commit", "-q", "-m", "start"]]) execFileSync("git", args, { cwd: root, env });
      return new Promise((done) => {
        execFile("bash", ["scripts/deploy-prod.sh", "--no-alias"], { cwd: root, env: { ...env, RUN: run, OTHER: other } }, (_err, stdout) => done(stdout));
      });
    };
    const [a, b] = await Promise.all([deploy("aaa", "bbb"), deploy("bbb", "aaa")]);
    assert.match(a, /deployment: https:\/\/armory-aaa-darwain\.vercel\.app/);
    assert.match(b, /deployment: https:\/\/armory-bbb-darwain\.vercel\.app/);
  } finally {
    rmSync(tmp, { recursive: true, force: true });
  }
});
