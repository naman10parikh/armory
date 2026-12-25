import { describe, expect, it } from "vitest";
import { packageOf, parseRunCommand, plainRun } from "../src/fetch.js";

const plain = (text: string) => {
  const run = parseRunCommand(text)!;
  return plainRun(run, packageOf(run)!);
};

describe("plainRun keeps the program a package flag names", () => {
  it("keeps it for uvx --from and npx -p", () => {
    expect(plain("uvx --from acme-tools acme-mcp")).toEqual({ command: "uvx", args: ["--from", "acme-tools", "acme-mcp"] });
    expect(plain("uvx --from=acme-tools acme-mcp")).toEqual({ command: "uvx", args: ["--from", "acme-tools", "acme-mcp"] });
    expect(plain("npx -y -p @acme/tools acme-mcp")).toEqual({ command: "npx", args: ["-y", "-p", "@acme/tools", "acme-mcp"] });
  });

  it("still drops the prose after a plain command", () => {
    expect(plain("Install: npx -y acme-mcp and restart")).toEqual({ command: "npx", args: ["-y", "acme-mcp"] });
    expect(plain("runs via uvx acme-mcp for any city")).toEqual({ command: "uvx", args: ["acme-mcp"] });
  });
});
