import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { validateAndCopy } from "../src/submit.js";

let root = "";

beforeEach(() => {
  root = mkdtempSync(join(tmpdir(), "armory-submit-waiting-"));
  mkdirSync(join(root, "brain"));
  vi.stubEnv("ENGRAM_ROOT", root);
});

afterEach(() => {
  vi.unstubAllEnvs();
  rmSync(root, { recursive: true, force: true });
});

function draft(folder: string, type: string, description: string): string {
  mkdirSync(join(root, folder), { recursive: true });
  const file = join(root, folder, "playwright.md");
  writeFileSync(file, `---\nname: playwright\ntype: ${type}\ndescription: ${description}\nsource_url: https://github.com/acme/${type}\nlicense: MIT\n---\n`);
  return file;
}

describe("armory submit with a file already waiting", () => {
  it("keeps the waiting component when another one has its name", () => {
    const first = validateAndCopy(draft("a", "mcps", "Drive a browser."));
    expect(first.ok).toBe(true);
    const second = validateAndCopy(draft("b", "skills", "Write browser tests."));
    expect(second.ok).toBe(false);
    expect(second.errors[0]).toMatch(/already waiting/);
    expect(readFileSync(first.dest, "utf8")).toContain("type: mcps");
  });

  it("still takes a new version of the same component", () => {
    validateAndCopy(draft("a", "mcps", "Drive a browser."));
    const again = validateAndCopy(draft("a", "mcps", "Drive a real browser."));
    expect(again.ok).toBe(true);
    expect(readFileSync(again.dest, "utf8")).toContain("Drive a real browser.");
  });
});
