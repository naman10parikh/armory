// install.sh --cli opencode writes the entry shape OpenCode's schema accepts, in a new and in an existing file.
import { test } from "node:test";
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const INSTALL = join(dirname(fileURLToPath(import.meta.url)), "..", "install.sh");

for (const before of [null, { theme: "dark", mcp: { other: { type: "local", command: ["other"] } } }]) {
  test(`install.sh opencode: a typed entry in ${before ? "an existing" : "a new"} opencode.json`, () => {
    const root = mkdtempSync(join(tmpdir(), "armory-install-"));
    try {
      const file = join(root, "opencode.json");
      if (before) writeFileSync(file, JSON.stringify(before));
      const r = spawnSync("bash", [INSTALL, "--cli", "opencode"], { cwd: root, encoding: "utf8" });
      assert.equal(r.status, 0, r.stderr);
      const cfg = JSON.parse(readFileSync(file, "utf8"));
      assert.deepEqual(cfg.mcp.armory, { type: "local", command: ["npx", "-y", "armory-mcp"] });
      if (before) assert.deepEqual([cfg.theme, cfg.mcp.other], [before.theme, before.mcp.other]);
    } finally {
      rmSync(root, { recursive: true, force: true });
    }
  });
}
