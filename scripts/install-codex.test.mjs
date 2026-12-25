// install.sh --cli codex adds the server to .codex/config.toml, the file Codex reads, once, and keeps what was there.
import { test } from "node:test";
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const INSTALL = join(dirname(fileURLToPath(import.meta.url)), "..", "install.sh");

test("install.sh codex: one table in config.toml after two runs, old settings kept", () => {
  const root = mkdtempSync(join(tmpdir(), "armory-install-"));
  try {
    const file = join(root, ".codex", "config.toml");
    mkdirSync(dirname(file));
    writeFileSync(file, 'approval_policy = "on-request"'); // no newline at the end
    for (let i = 0; i < 2; i++) {
      const r = spawnSync("bash", [INSTALL, "--cli", "codex"], { cwd: root, encoding: "utf8" });
      assert.equal(r.status, 0, r.stderr);
    }
    assert.equal(
      readFileSync(file, "utf8"),
      'approval_policy = "on-request"\n[mcp_servers.armory]\ncommand = "npx"\nargs = ["-y", "armory-mcp"]\n',
    );
    assert.equal(existsSync(join(root, ".codex", "mcp.json")), false, "Codex does not read mcp.json");
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});
