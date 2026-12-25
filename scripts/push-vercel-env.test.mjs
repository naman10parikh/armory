// push-vercel-env.sh against a stand-in `vercel` and a throw-away HOME: no network, no real secret.
import { test } from "node:test";
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";

const SCRIPT = fileURLToPath(new URL("./push-vercel-env.sh", import.meta.url));
// Keeps each variable as a file in $STORE. Like the real CLI, `env add` refuses an existing name without --force.
const VERCEL = `#!/bin/sh
case "$1 $2" in
  "env rm") rm -f "$STORE/$3" ;;
  "env add")
    [ -n "$FAIL" ] && exit 1
    case " $* " in *" --force "*) ;; *) [ -e "$STORE/$3" ] && exit 1 ;; esac
    cat > "$STORE/$3" ;;
esac
`;

function push(fail) {
  const root = mkdtempSync(join(tmpdir(), "armory-push-env-"));
  try {
    for (const d of ["bin", "store", "home/energy"]) mkdirSync(join(root, d), { recursive: true });
    writeFileSync(join(root, "bin", "vercel"), VERCEL, { mode: 0o755 });
    writeFileSync(join(root, "home", "energy", ".env"), "GEMINI_API_KEY=new-value\n");
    const stored = join(root, "store", "GEMINI_API_KEY");
    writeFileSync(stored, "old-value");
    const run = spawnSync("bash", [SCRIPT], {
      encoding: "utf8",
      env: { PATH: `${join(root, "bin")}:/usr/bin:/bin`, HOME: join(root, "home"), STORE: join(root, "store"), FAIL: fail ? "1" : "" },
    });
    return { status: run.status, value: existsSync(stored) ? readFileSync(stored, "utf8") : null };
  } finally { rmSync(root, { recursive: true, force: true }); }
}

test("push-vercel-env: a failed add keeps the value already in production and exits non-zero", () => {
  assert.deepEqual(push(true), { status: 1, value: "old-value" });
});

test("push-vercel-env: a working add replaces the value and exits 0", () => {
  assert.deepEqual(push(false), { status: 0, value: "new-value" });
});
