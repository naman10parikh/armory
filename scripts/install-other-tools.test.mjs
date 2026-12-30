// The two doors that install.sh does not cover. install.ps1 (Windows) writes only files that each tool reads, in the shape
// it accepts, and nobody is sent to install this repository as a Gemini extension while skills/ holds the catalog.
import { test } from "node:test";
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..");
const read = (path) => readFileSync(join(ROOT, path), "utf8");
const skip = Boolean(spawnSync("pwsh", ["-v"]).error) && "PowerShell is not installed";

// Runs install.ps1 in a throw-away folder that is also the home folder, then hands both to the check.
function install(cli, files, check) {
  const root = mkdtempSync(join(tmpdir(), "armory-install-"));
  try {
    for (const [name, text] of Object.entries(files)) {
      mkdirSync(dirname(join(root, name)), { recursive: true });
      writeFileSync(join(root, name), text);
    }
    const run = () =>
      spawnSync("pwsh", ["-NoProfile", "-File", join(ROOT, "install.ps1"), "-Cli", cli], {
        cwd: root,
        encoding: "utf8",
        env: { ...process.env, HOME: root, USERPROFILE: root },
      });
    check(run, (name) => (existsSync(join(root, name)) ? readFileSync(join(root, name), "utf8") : null));
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
}

test("install.ps1: a typed entry for OpenCode, and no file that Codex or Hermes never reads", () => {
  const text = read("install.ps1");
  const body = text.match(/function Install-OpenCode \{([\s\S]*?)\n\}/)?.[1] ?? "";
  assert.match(body, /Inject-McpEntry "opencode\.json" "mcp" @\{ type = "local"; command = @\("npx", "-y", "armory-mcp"\) \}/);
  assert.doesNotMatch(text, /\.codex.mcp\.json|\.hermes.config\.json/);
});

test("install.ps1 opencode: the file it writes", { skip }, () => {
  install("opencode", {}, (run, out) => {
    const r = run();
    assert.equal(r.status, 0, r.stderr);
    const cfg = JSON.parse(out("opencode.json").trim()); // trim() drops a byte order mark too
    assert.deepEqual(cfg.mcp.armory, { type: "local", command: ["npx", "-y", "armory-mcp"] });
  });
});

test("install.ps1 codex: one table in config.toml after two runs, old settings kept", { skip }, () => {
  install("codex", { ".codex/config.toml": 'approval_policy = "on-request"' }, (run, out) => {
    for (let i = 0; i < 2; i++) {
      const r = run();
      assert.equal(r.status, 0, r.stderr);
    }
    assert.equal(
      out(".codex/config.toml").replaceAll("\r\n", "\n"),
      'approval_policy = "on-request"\n[mcp_servers.armory]\ncommand = "npx"\nargs = ["-y", "armory-mcp"]\n',
    );
    assert.equal(out(".codex/mcp.json"), null, "Codex does not read mcp.json");
  });
});

for (const [name, yaml] of [
  ["another server", "mcp_servers:\n  other:\n    command: other\n"],
  ["armory under another key", "mcp_servers:\n  other:\n    command: other\nprofiles:\n  armory:\n    a: 1\n"],
]) {
  test(`install.ps1 hermes, ${name}: shows the block and does not say it is wired`, { skip }, () => {
    install("hermes", { ".hermes/config.yaml": yaml }, (run, out) => {
      const r = run();
      assert.equal(r.status, 1, "nothing was wired, so the exit code says so");
      assert.match(r.stdout, /mcp_servers:\r?\n  armory:\r?\n    command: npx/);
      assert.doesNotMatch(r.stdout, /MCP wired|install complete/);
      assert.equal(out(".hermes/config.yaml"), yaml, "the user's file is not touched");
      assert.equal(out(".hermes/config.json"), null, "Hermes does not read this file");
    });
  });
}

test("install.ps1 hermes: a run after the block was added succeeds", { skip }, () => {
  const yaml = 'model: x\nmcp_servers:\n  armory:\n    command: npx\n    args: ["-y", "armory-mcp"]\n';
  install("hermes", { ".hermes/config.yaml": yaml }, (run) => {
    const r = run();
    assert.equal(r.status, 0, r.stderr);
    assert.match(r.stdout, /already in ~\/\.hermes\/config\.yaml/);
  });
});

test("Gemini CLI: this repository is no extension while skills/ holds the catalog", () => {
  const own = JSON.parse(read(".claude-plugin/plugin.json")).skills.length;
  const all = readdirSync(join(ROOT, "skills")).filter((name) => existsSync(join(ROOT, "skills", name, "SKILL.md"))).length;
  if (all <= own) return; // only Armory's own skills are left there, so an extension brings no others
  assert.doesNotMatch(read("README.md"), /gemini extensions install/);
  assert.equal(existsSync(join(ROOT, "gemini-extension.json")), false, `an extension loads all ${all} folders in skills/`);
});
