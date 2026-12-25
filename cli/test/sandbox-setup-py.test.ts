import { afterEach, describe, it, expect, vi } from "vitest";
import type { Component } from "../src/catalog.js";
import { sandboxVet } from "../src/sandbox.js";

// No sandbox is booted: the stub answers the clone, then prints what the inspect script prints.
vi.mock("e2b", () => ({
  Sandbox: {
    create: async () => ({
      sandboxId: "stub",
      commands: {
        run: async (cmd: string) => ({
          exitCode: 0,
          stderr: "",
          stdout: cmd.startsWith("git clone") ? "" : '{"files":3,"manifests":"setup.py,","scripts":"","tests":""}\n',
        }),
      },
      kill: async () => undefined,
    }),
  },
}));

afterEach(() => vi.unstubAllEnvs());

describe("sandboxVet", () => {
  it("flags setup.py as install-time code", async () => {
    vi.stubEnv("E2B_API_KEY", "stub");
    const report = await sandboxVet({ name: "py-tool", source_repo: "acme/py-tool", source_url: "" } as Component);
    expect(report.manifests).toEqual(["setup.py"]);
    expect(report.installScripts).toEqual(["setup.py"]);
    expect(report.verdict).toBe("review install-time code before installing");
  });
});
