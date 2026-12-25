// install.sh --cli hermes claims success only when armory is in ~/.hermes/config.yaml, the file Hermes reads.
import { test } from "node:test";
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const INSTALL = join(dirname(fileURLToPath(import.meta.url)), "..", "install.sh");

// Runs the installer with a throw-away home folder that holds the given config.yaml (null: none).
function install(yaml) {
  const home = mkdtempSync(join(tmpdir(), "armory-install-"));
  try {
    const file = join(home, ".hermes", "config.yaml");
    if (yaml !== null) {
      mkdirSync(dirname(file));
      writeFileSync(file, yaml);
    }
    const r = spawnSync("bash", [INSTALL, "--cli", "hermes"], { cwd: home, encoding: "utf8", env: { ...process.env, HOME: home } });
    assert.equal(existsSync(join(home, ".hermes", "config.json")), false, "Hermes does not read this file");
    if (yaml !== null) assert.equal(readFileSync(file, "utf8"), yaml, "the user's file is not touched");
    return r;
  } finally {
    rmSync(home, { recursive: true, force: true });
  }
}

for (const [name, yaml] of [
  ["no config", null],
  ["another server", "mcp_servers:\n  other:\n    command: other\n"],
  ["armory under another key", "mcp_servers:\n  other:\n    command: other\nprofiles:\n  armory:\n    a: 1\n"],
]) {
  test(`install.sh hermes, ${name}: shows the block and does not say it is wired`, () => {
    const r = install(yaml);
    assert.equal(r.status, 1, "nothing was wired, so the exit code says so");
    assert.match(r.stdout, /^mcp_servers:\n  armory:\n    command: npx\n/m);
    assert.doesNotMatch(r.stdout, /MCP wired|install complete/);
  });
}

test("install.sh hermes: a run after the block was added succeeds", () => {
  const r = install('model: x\nmcp_servers:\n  armory:\n    command: npx\n    args: ["-y", "armory-mcp"]\n');
  assert.equal(r.status, 0, r.stderr);
  assert.match(r.stdout, /already in ~\/\.hermes\/config\.yaml/);
});
