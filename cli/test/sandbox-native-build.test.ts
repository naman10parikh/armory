import { execFileSync } from "node:child_process";
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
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

  it("still clears a package with neither", async () => {
    writeFileSync(join(repo, "package.json"), "{}");
    expect((await vet()).verdict).toBe("no install-time code found");
  });
});
