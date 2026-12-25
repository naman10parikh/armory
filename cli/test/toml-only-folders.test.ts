import { afterEach, beforeEach, describe, it, expect } from "vitest";
import { mkdirSync, mkdtempSync, readdirSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { installedSomething, runInstall } from "../src/install.js";
import { LAYOUTS } from "../src/targets.js";

// Gemini CLI commands and Codex sub-agents are TOML files. A Markdown file there does not load.
describe("harness folders that take TOML only", () => {
  let root = "";
  const before = process.env.ENGRAM_ROOT;

  beforeEach(() => {
    root = mkdtempSync(join(tmpdir(), "armory-toml-"));
    mkdirSync(join(root, "brain")); // a clone, so no note is read over the network
    mkdirSync(join(root, "project"));
    const row = (name: string, type: string) => ({
      name, type, description: "A test row.", source_repo: "acme/kit", tags: [], stars: null,
      source_url: `https://github.com/acme/kit/blob/main/${name}.md`, path: `components/${type}/${name}.md`,
    });
    const components = [row("acme-command", "workflows"), row("acme-agent", "subagents")];
    writeFileSync(join(root, "catalog.json"), JSON.stringify({ components }));
    process.env.ENGRAM_ROOT = root;
  });

  afterEach(() => {
    if (before === undefined) delete process.env.ENGRAM_ROOT;
    else process.env.ENGRAM_ROOT = before;
    rmSync(root, { recursive: true, force: true });
  });

  it("says nothing was installed instead of writing a Markdown file there", () => {
    expect(LAYOUTS.gemini.workflows).toBeNull();
    expect(LAYOUTS.codex.subagents).toBeNull();
    const to = join(root, "project");
    for (const [name, cli] of [["acme-command", "gemini"], ["acme-agent", "codex"]]) {
      const report = runInstall(name, { cli, to, force: false, dryRun: false });
      expect(installedSomething(report)).toBe(false);
      expect(report.steps[0].detail).toContain(`${cli} has no home for`);
    }
    expect(readdirSync(to)).toEqual([]);
  });
});
