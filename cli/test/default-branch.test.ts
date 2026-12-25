import { expect, it, vi } from "vitest";

// A repository whose default branch is master: GitHub answers for HEAD and master, and 404s for main.
vi.mock("node:child_process", () => {
  const execFileSync = (cmd: string, args: string[]): string => {
    if (cmd === "gh" && /\/contents\/SKILL\.md\?ref=(HEAD|master)$/.test(args[1] ?? "")) {
      return Buffer.from("# old skill\n").toString("base64");
    }
    throw new Error("HTTP 404");
  };
  return { execFileSync, default: { execFileSync } };
});

import { fetchFile, parseGitHubUrl } from "../src/fetch.js";

it("reads a whole-repository component from the default branch, not from one called main", () => {
  const ref = parseGitHubUrl("https://github.com/acme/old-skill", "acme/old-skill");
  expect(ref).not.toBeNull();
  expect(fetchFile(ref!, "SKILL.md")).toBe("# old skill\n");
  expect(parseGitHubUrl("https://github.com/acme/x/blob/main/a.md", "")?.ref).toBe("main");
});
