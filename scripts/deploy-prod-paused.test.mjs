// deploy-prod.sh: a paused site stops the deploy before anything is copied or uploaded. Runs a copy of the script in a
// throw-away repository with stand-ins for `curl` and `vercel`; nothing is deployed.
import { test } from "node:test";
import assert from "node:assert/strict";
import { execFileSync, spawnSync } from "node:child_process";
import { copyFileSync, existsSync, mkdirSync, mkdtempSync, realpathSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

function deploy(headers) {
  const tmp = realpathSync(mkdtempSync(join(tmpdir(), "deploy-paused-")));
  try {
    const root = join(tmp, "repo"), bin = join(tmp, "bin"), called = join(tmp, "vercel-was-called");
    for (const d of [join(root, "scripts"), join(root, "web", "scripts"), join(root, "web", ".vercel"), bin]) mkdirSync(d, { recursive: true });
    copyFileSync(join(dirname(fileURLToPath(import.meta.url)), "deploy-prod.sh"), join(root, "scripts", "deploy-prod.sh"));
    writeFileSync(join(root, "web", "scripts", "copy-data.mjs"), "");
    writeFileSync(join(bin, "curl"), `#!/bin/sh\nprintf '${headers}'\n`, { mode: 0o755 });
    writeFileSync(join(bin, "vercel"), `#!/bin/sh\ntouch "${called}"\nexit 1\n`, { mode: 0o755 });
    const env = {
      ...process.env, PATH: `${bin}:${process.env.PATH}`, GIT_CONFIG_GLOBAL: "/dev/null", GIT_CONFIG_NOSYSTEM: "1",
      GIT_AUTHOR_NAME: "t", GIT_AUTHOR_EMAIL: "t@example.com", GIT_COMMITTER_NAME: "t", GIT_COMMITTER_EMAIL: "t@example.com",
    };
    for (const args of [["init", "-q"], ["add", "-A"], ["commit", "-q", "-m", "start"]]) execFileSync("git", args, { cwd: root, env });
    const r = spawnSync("bash", ["scripts/deploy-prod.sh"], { cwd: root, env, encoding: "utf8" });
    return { status: r.status, out: r.stdout, called: existsSync(called) };
  } finally {
    rmSync(tmp, { recursive: true, force: true });
  }
}

test("deploy-prod: a paused site stops the deploy at once and says who can resume it", () => {
  const r = deploy("HTTP/2 503 \\r\\nx-vercel-error: DEPLOYMENT_PAUSED\\r\\n\\r\\n");
  assert.equal(r.status, 1);
  assert.match(r.out, /not deployed: .* is paused on Vercel/);
  assert.equal(r.called, false, "nothing was uploaded");
});

test("deploy-prod: a site that answers is deployed as before", () => {
  const r = deploy("HTTP/2 200 \\r\\ncontent-type: text/html\\r\\n\\r\\n");
  assert.doesNotMatch(r.out, /paused/);
  assert.equal(r.called, true);
});
