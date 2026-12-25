import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { existsSync, mkdirSync, mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { submitMarkdown } from "../src/submit.js";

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

describe("submitMarkdown with a quoted empty field", () => {
  it.each(['""', "''"])("rejects name: %s and writes nothing", (empty) => {
    const result = submitMarkdown(
      `---\nname: ${empty}\ntype: mcps\ndescription: Use it in a test.\nsource_url: https://github.com/acme/thing\nlicense: MIT\n---\nBody\n`,
    );
    expect(result.ok).toBe(false);
    expect(result.errors).toContain('field "name" is empty.');
    expect(existsSync(join(root, "incoming", ".md"))).toBe(false);
  });
});
