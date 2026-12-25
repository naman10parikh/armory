// crawl-to-pr --pr: a second run on the same day opens its own pull request.
// Runs a copy of the script in a throw-away repository, with a local bare origin and a stand-in `gh`.
import { test } from "node:test";
import assert from "node:assert/strict";
import { execFileSync, spawnSync } from "node:child_process";
import { copyFileSync, mkdirSync, mkdtempSync, readFileSync, realpathSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const REPO = join(dirname(fileURLToPath(import.meta.url)), "..");
const FILES = ["scripts/crawl-to-pr.mjs", "ingest/crawl.mjs", "ingest/catalog.mjs", "ingest/promote.mjs", "ingest/test-gate.mjs",
  "ingest/surface.mjs", "lib/rank.mjs", "lib/same-component.mjs", "web/src/data/install-check.json"];

test("crawl-to-pr --pr: two runs on one day, two branches, two pull requests", () => {
  const tmp = realpathSync(mkdtempSync(join(tmpdir(), "crawl-to-pr-")));
  try {
    const root = join(tmp, "repo"), bin = join(tmp, "bin"), log = join(tmp, "gh.log");
    const put = (path, text) => { mkdirSync(dirname(join(root, path)), { recursive: true }); writeFileSync(join(root, path), text); };
    for (const f of FILES) { mkdirSync(dirname(join(root, f)), { recursive: true }); copyFileSync(join(REPO, f), join(root, f)); }
    mkdirSync(bin);
    writeFileSync(join(bin, "gh"), `#!/bin/sh\necho "$@" >> '${log}'\n`, { mode: 0o755 });
    const env = {
      ...process.env, PATH: `${bin}:${process.env.PATH}`, GIT_CONFIG_GLOBAL: "/dev/null", GIT_CONFIG_NOSYSTEM: "1",
      GIT_AUTHOR_NAME: "t", GIT_AUTHOR_EMAIL: "t@example.com", GIT_COMMITTER_NAME: "t", GIT_COMMITTER_EMAIL: "t@example.com",
    };
    const git = (...args) => execFileSync("git", args, { cwd: root, env, encoding: "utf8", stdio: ["ignore", "pipe", "pipe"] }).trim();
    const run = (names) => {
      put("brain/discovered.json", JSON.stringify({
        generated_at: "2026-12-01T00:00:00.000Z",
        candidates: names.map((name) => ({
          name, url: `https://github.com/${name}`, stars: 100, description: "An MCP server that reads the weather report.",
          pushed_at: "2026-12-01T00:00:00Z", why: "new to catalog; matched topic:mcp-server",
        })),
      }));
      return spawnSync(process.execPath, ["scripts/crawl-to-pr.mjs", "--apply", "--pr"], { cwd: root, env, encoding: "utf8" });
    };

    put(".gitignore", "incoming/*\nbrain/discovered.json\nbrain/crawl-feed-plan.json\n/catalog.json.gz\n");
    put("README.md", "# t\n\n**Last updated:** never\n");
    put("catalog.json", JSON.stringify({ components: [] }));
    git("init", "-q", "-b", "main");
    execFileSync("git", ["init", "-q", "--bare", join(tmp, "origin.git")], { env });
    git("remote", "add", "origin", join(tmp, "origin.git"));
    git("add", "-A");
    git("commit", "-q", "-m", "start");

    const one = run(["o/first-mcp"]);
    assert.equal(one.status, 0, one.stderr);
    const two = run(["o/first-mcp", "o/second-mcp"]);
    assert.equal(two.status, 0, two.stderr);
    assert.equal(readFileSync(log, "utf8").split("pr create").length - 1, 2);
    assert.ok(git("ls-tree", "-r", "--name-only", "HEAD").includes("brain/components/mcps/o-second-mcp.md"), "the second note is committed");
  } finally {
    rmSync(tmp, { recursive: true, force: true });
  }
});
