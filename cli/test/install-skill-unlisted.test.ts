import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { existsSync, mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

// A machine without `gh`: only curl answers, and the public listing answers when `api.up` is true. No network.
const api = vi.hoisted(() => ({ up: true }));
vi.mock("node:child_process", () => {
  const folders: Record<string, object[]> = {
    "skills/pdf": [
      { name: "SKILL.md", type: "file", path: "skills/pdf/SKILL.md" },
      { name: "scripts", type: "dir", path: "skills/pdf/scripts" },
    ],
    "skills/pdf/scripts": [{ name: "fill.py", type: "file", path: "skills/pdf/scripts/fill.py" }],
  };
  const files: Record<string, string> = {
    "SKILL.md": "# solo\n",
    "skills/pdf/SKILL.md": "# pdf\n",
    "skills/pdf/scripts/fill.py": "print('fill')\n",
  };
  const execFileSync = (cmd: string, args: string[]): string | Buffer => {
    const url = args[args.length - 1];
    const raw = /^https:\/\/raw\.githubusercontent\.com\/acme\/skills\/main\/(.+)$/.exec(url)?.[1] ?? "";
    const listed = /^https:\/\/api\.github\.com\/repos\/acme\/skills\/contents\/([^?]+)/.exec(url)?.[1] ?? "";
    if (cmd === "curl" && files[raw]) return Buffer.from(files[raw]);
    if (cmd === "curl" && api.up && folders[listed]) return JSON.stringify(folders[listed]);
    throw new Error(`not found: ${cmd} ${args.join(" ")}`);
  };
  return { execFileSync, default: { execFileSync } };
});

import { installedSomething, runInstall } from "../src/install.js";

let root = "";
let project = "";
const row = (name: string, path: string) => ({
  name, type: "skills", description: "A skill.", source_repo: "acme/skills",
  source_url: `https://github.com/acme/skills/blob/main/${path}`, license: "MIT", cli_compat: [],
  maturity: "beta", stars: null, eval_score: null, verified_at: "", related: [], tags: [], path: `components/skills/${name}.md`,
});

beforeEach(() => {
  root = mkdtempSync(join(tmpdir(), "armory-unlisted-root-"));
  project = mkdtempSync(join(tmpdir(), "armory-unlisted-project-"));
  mkdirSync(join(root, "brain"));
  const components = [row("pdf", "skills/pdf/SKILL.md"), row("solo", "SKILL.md")];
  writeFileSync(join(root, "catalog.json"), JSON.stringify({ generated_at: "", counts: { total: 2, by_type: {} }, components }));
  vi.stubEnv("ENGRAM_ROOT", root);
});

afterEach(() => {
  vi.unstubAllEnvs();
  rmSync(root, { recursive: true, force: true });
  rmSync(project, { recursive: true, force: true });
});

const install = (name: string) => runInstall(name, { cli: "claude", to: project, force: false, dryRun: false });
const placed = (...path: string[]) => existsSync(join(project, ".claude", "skills", ...path));

describe("armory install of a skill without gh", () => {
  it("lists the folder through the public API and places every file", () => {
    api.up = true;
    expect(installedSomething(install("pdf"))).toBe(true);
    expect(placed("pdf", "SKILL.md")).toBe(true);
    expect(placed("pdf", "scripts", "fill.py")).toBe(true);
  });

  it("does not claim a skill whose folder could not be listed", () => {
    api.up = false;
    expect(installedSomething(install("pdf"))).toBe(false);
    expect(placed("pdf")).toBe(false);
  });

  it("still places a SKILL.md that sits at the repository root", () => {
    api.up = false;
    expect(installedSomething(install("solo"))).toBe(true);
    expect(placed("solo", "SKILL.md")).toBe(true);
  });
});
