// Which .env file push-vercel-env.sh reads each name from: a stand-in `vercel` and a throw-away HOME, no real secret.
import { test } from "node:test";
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";

const SCRIPT = fileURLToPath(new URL("./push-vercel-env.sh", import.meta.url));
const VERCEL = `#!/bin/sh
[ "$1 $2" = "env add" ] && cat > "$STORE/$3"
exit 0
`;

test("push-vercel-env: the mail key comes from energy/.env even when sentinel/.env has one, the Gemini key from sentinel/.env", () => {
  const root = mkdtempSync(join(tmpdir(), "armory-push-source-"));
  try {
    for (const d of ["bin", "store", "home/energy", "home/sentinel"]) mkdirSync(join(root, d), { recursive: true });
    writeFileSync(join(root, "bin", "vercel"), VERCEL, { mode: 0o755 });
    for (const who of ["energy", "sentinel"]) writeFileSync(join(root, "home", who, ".env"), `GEMINI_API_KEY=${who}-value\nAGENTMAIL_API_KEY=${who}-value\n`);
    const run = spawnSync("bash", [SCRIPT], {
      encoding: "utf8",
      env: { PATH: `${join(root, "bin")}:/usr/bin:/bin`, HOME: join(root, "home"), STORE: join(root, "store") },
    });
    assert.equal(run.status, 0, run.stderr);
    assert.equal(readFileSync(join(root, "store", "AGENTMAIL_API_KEY"), "utf8"), "energy-value");
    assert.equal(readFileSync(join(root, "store", "GEMINI_API_KEY"), "utf8"), "sentinel-value");
  } finally { rmSync(root, { recursive: true, force: true }); }
});
