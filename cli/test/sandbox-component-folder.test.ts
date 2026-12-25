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
  repo = mkdtempSync(join(tmpdir(), "armory-vet-folder-"));
  execFileSync("git", ["init", "-q", repo]);
  writeFileSync(join(repo, "package.json"), JSON.stringify({ name: "mono" }));
  mkdirSync(join(repo, "src", "files"), { recursive: true });
  writeFileSync(join(repo, "src", "files", "package.json"), JSON.stringify({ name: "files", scripts: { postinstall: "node x.js" } }));
});

afterEach(() => {
  vi.unstubAllEnvs();
  rmSync(repo, { recursive: true, force: true });
});

describe("sandboxVet of a component inside a monorepo", () => {
  it.each([
    "https://github.com/acme/mono/blob/main/src/files/README.md",
    "https://github.com/acme/mono/tree/main/src/files",
  ])("reads the manifest in the component's own folder: %s", async (source_url) => {
    const report = await sandboxVet({ name: "files", source_repo: "acme/mono", source_url } as Component);
    expect(report.installScripts).toEqual(["src/files/postinstall"]);
    expect(report.verdict).toBe("review install-time code before installing");
  });

  it("still reads only the root for a row that points at the whole repository", async () => {
    const report = await sandboxVet({ name: "mono", source_repo: "acme/mono", source_url: "https://github.com/acme/mono" } as Component);
    expect(report.manifests).toEqual(["package.json"]);
    expect(report.installScripts).toEqual([]);
  });
});
