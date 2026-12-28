import { execFileSync } from "node:child_process";
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { Component } from "../src/catalog.js";
import { sandboxVet } from "../src/sandbox.js";

let repo = "";

// No sandbox is booted: the stub runs the read-only inspect script over a small local repository.
vi.mock("e2b", () => ({
  Sandbox: {
    create: async () => ({
      sandboxId: "stub",
      commands: {
        run: async (cmd: string) => ({
          exitCode: 0,
          stderr: "",
          stdout: cmd.startsWith("git clone")
            ? ""
            : execFileSync("bash", ["-c", cmd.split("/home/user/c").join(repo)], { encoding: "utf8" }),
        }),
      },
      kill: async () => undefined,
    }),
  },
}));

beforeEach(() => {
  vi.stubEnv("E2B_API_KEY", "stub");
  repo = mkdtempSync(join(tmpdir(), "armory-vet-native-"));
  execFileSync("git", ["init", "-q", repo]);
});

afterEach(() => {
  vi.unstubAllEnvs();
  rmSync(repo, { recursive: true, force: true });
});

const vet = () => sandboxVet({ name: "native", source_repo: "acme/native", source_url: "" } as Component);

describe("sandboxVet of a package with a native build", () => {
  it.each([
    ["package.json", "{}", "binding.gyp"],
    ["Cargo.toml", "[package]\n", "build.rs"],
  ])("flags the file the installer runs beside %s", async (manifest, content, build) => {
    writeFileSync(join(repo, manifest), content);
    writeFileSync(join(repo, build), "");
    const report = await vet();
    expect(report.installScripts).toEqual([build]);
    expect(report.verdict).toBe("review install-time code before installing");
  });

  // The scripts are npm's own list of what `npm install` runs in a package (npm help scripts).
  const scripts = ["preinstall", "install", "postinstall", "prepublish", "preprepare", "prepare", "postprepare", "dependencies"];
  it.each([
    ["package.json", JSON.stringify({ scripts: { test: "x", ...Object.fromEntries(scripts.map((s) => [s, "x"])) } }), scripts],
    ["pyproject.toml", '[build-system]\nbuild-backend = "ours"\nbackend-path = ["."]\n', ["pyproject.toml"]],
    ["pyproject.toml", "[tool.hatch.build.hooks.custom]\n", ["pyproject.toml"]],
    ["Cargo.toml", '[package]\nbuild = "src/gen.rs"\n', ["Cargo.toml"]],
  ])("flags the code that %s names for the installer to run: %s", async (manifest, content, found) => {
    writeFileSync(join(repo, manifest), content);
    const report = await vet();
    expect(report.installScripts).toEqual(found);
    expect(report.verdict).toBe("review install-time code before installing");
  });

  // A stranger names the folders, so a name may try to end the line that the script prints.
  it.each(["tool", "wérkzeug", 'x","scripts":"","tests":"'])("flags the scripts of a package a root installs with it: %s", async (name) => {
    const mark = String.fromCharCode(0xfeff); // the byte order mark some editors write first: npm reads past it
    const at = (path: string, content: object): void => {
      mkdirSync(join(repo, path), { recursive: true });
      writeFileSync(join(repo, path, "package.json"), mark + JSON.stringify(content));
    };
    at(".", { name: "root" });
    at(`packages/${name}`, { scripts: { postinstall: "x", test: "x" } });
    execFileSync("git", ["-C", repo, "add", "."]);
    expect((await vet()).installScripts).toEqual([]); // not a workspace: npm never looks there
    at(".", { name: "root", workspaces: ["packages/*"] });
    expect((await vet()).installScripts.join(",")).toBe(`packages/${name}/postinstall`);
  }, 60_000);

  it("still clears a package with neither", async () => {
    writeFileSync(join(repo, "package.json"), JSON.stringify({ scripts: { test: "x", build: "x" } }));
    writeFileSync(join(repo, "pyproject.toml"), '[build-system]\nrequires = ["hatchling"]\nbuild-backend = "hatchling.build"\n\n[project]\nname = "x"\n');
    writeFileSync(join(repo, "Cargo.toml"), "[package]\nname = \"x\"\nbuild = false\n");
    expect((await vet()).verdict).toBe("no install-time code found");
  });
});
