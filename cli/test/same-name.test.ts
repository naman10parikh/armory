import { afterEach, expect, it, vi } from "vitest";
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { resolveComponent } from "../src/install.js";

const argv = process.argv;
let root = "";

afterEach(() => {
  process.argv = argv;
  vi.unstubAllEnvs();
  vi.restoreAllMocks();
  rmSync(root, { recursive: true, force: true });
});

it("armory get reads the same component armory install takes when two types share a name", async () => {
  root = mkdtempSync(join(tmpdir(), "armory-same-name-"));
  const row = (type: string, repo: string, stars: number) => ({
    name: "dup", type, description: "", source_repo: repo, source_url: `https://github.com/${repo}`, license: "MIT",
    cli_compat: [], maturity: "beta", stars, eval_score: null, verified_at: "", related: [], tags: [], path: `components/${type}/dup.md`,
  });
  const components = [row("mcps", "acme/dup-bridge", 5), row("memory", "acme/dup", 9000)];
  for (const c of components) {
    mkdirSync(join(root, "brain", "components", c.type), { recursive: true });
    writeFileSync(join(root, "brain", c.path), `note of ${c.source_repo}`);
  }
  writeFileSync(join(root, "catalog.json"), JSON.stringify({ generated_at: "", counts: { total: 2, by_type: {} }, components }));
  vi.stubEnv("ENGRAM_ROOT", root);
  expect(resolveComponent("dup")?.component.source_repo).toBe("acme/dup");

  const log = vi.spyOn(console, "log").mockImplementation(() => {});
  process.argv = ["node", "armory", "get", "dup"];
  await import("../src/index.js");
  await vi.waitFor(() => expect(log).toHaveBeenCalled());
  expect(log.mock.calls[0][0]).toBe("note of acme/dup");
});
