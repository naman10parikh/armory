import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

// The commit `main` points at ("" when GitHub cannot say), and the ref of every file and folder asked for.
const github = vi.hoisted(() => ({ commit: "", refs: [] as string[] }));

// A stand-in for `gh api`: one skill folder with a text file, a binary file and a subfolder. No network.
vi.mock("node:child_process", () => {
  const file = (path: string) => ({ name: path.split("/").pop(), type: "file", path });
  const folders: Record<string, object[]> = {
    "skills/pdf": [file("skills/pdf/SKILL.md"), file("skills/pdf/logo.png"), { name: "scripts", type: "dir", path: "skills/pdf/scripts" }],
    "skills/pdf/scripts": [file("skills/pdf/scripts/fill.py")],
  };
  const files: Record<string, Buffer> = {
    "skills/pdf/SKILL.md": Buffer.from("# pdf\n"),
    "skills/pdf/logo.png": Buffer.from([0x89, 0x50, 0x4e, 0x47, 0xff, 0x00, 0xfe]),
    "skills/pdf/scripts/fill.py": Buffer.from("print('fill')\n"),
  };
  const execFileSync = (cmd: string, args: string[]): string => {
    if (cmd === "gh" && github.commit && args[1] === "repos/acme/skills/commits/main") return `${github.commit}\n`;
    const ref = /\?ref=(.+)$/.exec(args[1] ?? "")?.[1];
    if (ref) github.refs.push(ref);
    const path = /\/contents\/([^?]+)/.exec(args[1] ?? "")?.[1] ?? "";
    if (cmd === "gh" && args[3] === ".content" && files[path]) return files[path].toString("base64");
    if (cmd === "gh" && args[3] !== ".content" && folders[path]) return folders[path].map((e) => JSON.stringify(e)).join("\n");
    throw new Error(`not found: ${cmd} ${args.join(" ")}`);
  };
  return { execFileSync, default: { execFileSync } };
});

import { installedSomething, runInstall } from "../src/install.js";

let root = "";
let project = "";

beforeEach(() => {
  github.commit = "";
  github.refs = [];
  root = mkdtempSync(join(tmpdir(), "armory-skill-root-"));
  project = mkdtempSync(join(tmpdir(), "armory-skill-project-"));
  mkdirSync(join(root, "brain"));
  const pdf = {
    name: "pdf", type: "skills", description: "Fill in PDF forms.", source_repo: "acme/skills",
    source_url: "https://github.com/acme/skills/blob/main/skills/pdf/SKILL.md", license: "MIT", cli_compat: [],
    maturity: "beta", stars: null, eval_score: null, verified_at: "", related: [], tags: [], path: "components/skills/pdf.md",
  };
  writeFileSync(join(root, "catalog.json"), JSON.stringify({ generated_at: "", counts: { total: 1, by_type: {} }, components: [pdf] }));
  vi.stubEnv("ENGRAM_ROOT", root);
});

afterEach(() => {
  vi.unstubAllEnvs();
  rmSync(root, { recursive: true, force: true });
  rmSync(project, { recursive: true, force: true });
});

describe("armory install of a skill folder", () => {
  it("places the files in its subfolders and keeps binary files byte for byte", () => {
    const report = runInstall("pdf", { cli: "claude", to: project, force: false, dryRun: false });
    expect(installedSomething(report)).toBe(true);
    const skill = join(project, ".claude", "skills", "pdf");
    expect(readFileSync(join(skill, "SKILL.md"), "utf8")).toBe("# pdf\n");
    expect(existsSync(join(skill, "scripts", "fill.py"))).toBe(true);
    expect([...readFileSync(join(skill, "logo.png"))]).toEqual([0x89, 0x50, 0x4e, 0x47, 0xff, 0x00, 0xfe]);
  });

  it("fetches every file from one commit and names it, but not when it kept an older file", () => {
    github.commit = "0123456789abcdef0123456789abcdef01234567";
    const install = () => runInstall("pdf", { cli: "claude", to: project, force: false, dryRun: false });
    const report = install();
    expect(installedSomething(report)).toBe(true);
    expect([...new Set(github.refs)]).toEqual([github.commit]);
    expect(report.followUp.join()).toContain(`https://github.com/acme/skills/compare/${github.commit}...main`);

    rmSync(join(project, ".claude", "skills", "pdf", "logo.png"));
    github.commit = "89abcdef0123456789abcdef0123456789abcdef";
    const again = install();
    expect(again.steps.map((s) => s.action).sort()).toEqual(["skipped", "skipped", "wrote-file"]);
    expect(again.followUp).toEqual([]);
  });
});
