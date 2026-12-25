// crawl-to-pr --pr: the commit carries browse folders that state its own catalog.json time, and its checks run.
// Runs a copy of the script in a throw-away repository, with a local bare origin and a stand-in `gh`.
import { test } from "node:test";
import assert from "node:assert/strict";
import { execFileSync, spawnSync } from "node:child_process";
import { copyFileSync, mkdirSync, mkdtempSync, realpathSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const REPO = join(dirname(fileURLToPath(import.meta.url)), "..");
const FILES = ["scripts/crawl-to-pr.mjs", "ingest/crawl.mjs", "ingest/catalog.mjs", "ingest/promote.mjs", "ingest/test-gate.mjs",
  "ingest/surface.mjs", "lib/rank.mjs", "lib/same-component.mjs", "web/src/data/install-check.json"];

test("crawl-to-pr --pr: the READMEs in the commit state the catalog.json time in the commit", () => {
  const tmp = realpathSync(mkdtempSync(join(tmpdir(), "crawl-to-pr-")));
  try {
    const root = join(tmp, "repo"), bin = join(tmp, "bin");
    const put = (path, text) => { mkdirSync(dirname(join(root, path)), { recursive: true }); writeFileSync(join(root, path), text); };
    for (const f of FILES) { mkdirSync(dirname(join(root, f)), { recursive: true }); copyFileSync(join(REPO, f), join(root, f)); }
    mkdirSync(bin);
    writeFileSync(join(bin, "gh"), "#!/bin/sh\nexit 0\n", { mode: 0o755 });
    const env = {
      ...process.env, PATH: `${bin}:${process.env.PATH}`, GIT_CONFIG_GLOBAL: "/dev/null", GIT_CONFIG_NOSYSTEM: "1",
      GIT_AUTHOR_NAME: "t", GIT_AUTHOR_EMAIL: "t@example.com", GIT_COMMITTER_NAME: "t", GIT_COMMITTER_EMAIL: "t@example.com",
    };
    const git = (...args) => execFileSync("git", args, { cwd: root, env, encoding: "utf8", stdio: ["ignore", "pipe", "pipe"] }).trim();

    put(".gitignore", "incoming/*\nbrain/discovered.json\nbrain/crawl-feed-plan.json\n/catalog.json.gz\n");
    put("README.md", "# t\n\n**Last updated:** never\n");
    put("mcps/README.md", "# mcps/\n\n**Last updated:** never\n");
    put("catalog.json", JSON.stringify({ components: [] }));
    put("brain/discovered.json", JSON.stringify({
      generated_at: "2026-12-01T00:00:00.000Z",
      candidates: [{ name: "o/fresh-mcp", url: "https://github.com/o/fresh-mcp", stars: 100, description: "An MCP server that reads the weather report.",
        pushed_at: "2026-12-01T00:00:00Z", why: "new to catalog; matched topic:mcp-server" }],
    }));
    git("init", "-q", "-b", "main");
    execFileSync("git", ["init", "-q", "--bare", join(tmp, "origin.git")], { env });
    git("remote", "add", "origin", join(tmp, "origin.git"));
    git("add", "-A");
    git("commit", "-q", "-m", "start");

    const r = spawnSync(process.execPath, ["scripts/crawl-to-pr.mjs", "--apply", "--pr"], { cwd: root, env, encoding: "utf8" });
    assert.equal(r.status, 0, r.stderr);
    const when = JSON.parse(git("show", "HEAD:catalog.json")).generated_at;
    assert.ok(when);
    for (const path of ["README.md", "mcps/README.md"]) {
      assert.ok(git("show", `HEAD:${path}`).includes(`**Last updated:** ${when} `), `${path} states ${when}`);
    }
    assert.equal(JSON.parse(git("show", "HEAD:mcps/o-fresh-mcp.json")).name, "o-fresh-mcp");
    assert.ok(!git("log", "-1", "--format=%B").includes("[skip ci]"), "the pull request's checks run");
  } finally {
    rmSync(tmp, { recursive: true, force: true });
  }
});
