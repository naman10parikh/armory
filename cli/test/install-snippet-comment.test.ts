import { describe, it, expect } from "vitest";
import { extractInstallSnippet } from "../src/catalog.js";

const note = (...install: string[]): string =>
  ["---", "name: foo-mcp", "---", "## How to install / invoke", ...install, "", "## Notes", "Needs a key."].join("\n");

describe("extractInstallSnippet and code blocks", () => {
  it("keeps a block that holds a comment and still stops at the next heading", () => {
    const block = ["```bash", "# with uv", "uvx foo-mcp", "```"];
    expect(extractInstallSnippet(note(...block))).toBe(block.join("\n"));
  });

  it("stops at the next heading after code fenced on one line", () => {
    expect(extractInstallSnippet(note("```uvx foo-mcp```"))).toBe("```uvx foo-mcp```");
  });
});
