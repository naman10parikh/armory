import { describe, it, expect } from "vitest";
import { rankComponents, type Component } from "../src/catalog.js";

const row = (name: string, tags: unknown): Component =>
  ({ name, type: "mcps", description: "Agent memory", tags }) as unknown as Component;

describe("rankComponents with a number for a tag", () => {
  it("ranks instead of throwing, and the number can be searched", () => {
    const rows = [row("yearbook", ["archive", 2024]), row("playwright-mcp", ["browser"])];
    expect(rankComponents(rows, "playwright").map((r) => r.component.name)).toEqual(["playwright-mcp"]);
    expect(rankComponents(rows, "2024").map((r) => r.component.name)).toEqual(["yearbook"]);
  });
});
