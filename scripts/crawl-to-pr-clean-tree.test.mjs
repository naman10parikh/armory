// crawl-to-pr --pr: uncommitted work in the tree is never pushed with the crawl's own commit.
// Runs a copy of the script in a throw-away repository, with a local bare origin and a stand-in `gh`.
import { test } from "node:test";
import assert from "node:assert/strict";
import { execFileSync, spawnSync } from "node:child_process";
import { copyFileSync, existsSync, mkdirSync, mkdtempSync, readFileSync, realpathSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const REPO = join(dirname(fileURLToPath(import.meta.url)), "..");
const FILES = ["scripts/crawl-to-pr.mjs", "ingest/crawl.mjs", "ingest/catalog.mjs", "ingest/promote.mjs", "ingest/test-gate.mjs",
  "ingest/surface.mjs", "lib/rank.mjs", "lib/same-component.mjs", "web/src/data/install-check.json"];

test("crawl-to-pr --pr: a staged draft and a half-edited note stay out of the pull request", () => {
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
    const note = (text) => `---\nname: o-known\ntype: mcps\ndescription: A server the catalog has.\nsource_repo: o/known\nsource_url: https://github.com/o/known\nlicense: MIT\nverified_at: 2026-05-26\ntags: [mcp]\n---\n${text}\n`;

    put(".gitignore", "incoming/*\nbrain/discovered.json\nbrain/crawl-feed-plan.json\n/catalog.json.gz\n");
    put("README.md", "# t\n\n**Last updated:** never\n");
    put("brain/components/mcps/o-known.md", note("Body."));
    put("catalog.json", JSON.stringify({ components: [{ name: "o-known", type: "mcps", source_repo: "o/known", source_url: "https://github.com/o/known" }] }));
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

    put("notes/draft.txt", "not ready\n");
    git("add", "notes/draft.txt");
    put("brain/components/mcps/o-known.md", note("Half an edit"));

    const r = spawnSync(process.execPath, ["scripts/crawl-to-pr.mjs", "--apply", "--pr"], { cwd: root, env, encoding: "utf8" });
    assert.equal(git("log", "--all", "--format=%s"), "start", "no commit was made with the other work in it");
    assert.doesNotMatch(existsSync(log) ? readFileSync(log, "utf8") : "", /pr create/);
    assert.notEqual(r.status, 0);
    assert.match(r.stderr, /uncommitted work/);
    assert.ok(existsSync(join(root, "incoming/crawl-feed/o-fresh-mcp.md")), "the stub waits for the next run");
  } finally {
    rmSync(tmp, { recursive: true, force: true });
  }
});
