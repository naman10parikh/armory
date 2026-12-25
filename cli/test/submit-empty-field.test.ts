import { afterEach, describe, it, expect, vi } from "vitest";
import { existsSync, mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { validateAndCopy } from "../src/submit.js";

afterEach(() => vi.unstubAllEnvs());

describe("validateAndCopy", () => {
  it("rejects a required field that is a quoted empty string", () => {
    const root = mkdtempSync(join(tmpdir(), "armory-submit-"));
    try {
      mkdirSync(join(root, "brain"));
      vi.stubEnv("ENGRAM_ROOT", root);
      const file = join(root, "thing.md");
      writeFileSync(
        file,
        '---\nname: ""\ntype: mcps\ndescription: A thing.\nsource_url: https://github.com/acme/thing\nlicense: MIT\n---\nBody\n',
      );
      const result = validateAndCopy(file);
      expect(result.ok).toBe(false);
      expect(result.errors).toContain('field "name" is empty.');
      expect(existsSync(join(root, "incoming", ".md"))).toBe(false);
    } finally {
      rmSync(root, { recursive: true, force: true });
    }
  });
});
