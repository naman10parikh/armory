import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { mkdirSync, mkdtempSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { submitMarkdown } from "../src/submit.js";

const note = (type: string, repo: string, text: string) => `---
name: dup
type: ${type}
description: Use it in a test.
source_url: https://github.com/${repo}
license: MIT
---
${text}
`;

let root = "";
beforeEach(() => {
  root = mkdtempSync(join(tmpdir(), "armory-submit-"));
  mkdirSync(join(root, "brain"));
  vi.stubEnv("ARMORY_ROOT", root);
});
afterEach(() => {
  vi.unstubAllEnvs();
  rmSync(root, { recursive: true, force: true });
});

describe("submitMarkdown with a name already waiting", () => {
  it("keeps another component's waiting file, and still takes a new version of the same one", () => {
    const file = join(root, "incoming", "dup.md");
    expect(submitMarkdown(note("mcps", "acme/dup-bridge", "first")).ok).toBe(true);
    expect(submitMarkdown(note("memory", "acme/dup", "other")).ok).toBe(false);
    expect(readFileSync(file, "utf8")).toContain("first");
    expect(submitMarkdown(note("mcps", "acme/dup-bridge", "second")).ok).toBe(true);
    expect(readFileSync(file, "utf8")).toContain("second");
  });
});
