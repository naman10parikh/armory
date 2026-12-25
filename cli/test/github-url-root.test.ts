import { describe, expect, it } from "vitest";
import { parseGitHubUrl } from "../src/fetch.js";

describe("parseGitHubUrl on a repository root written another way", () => {
  it("drops a fragment or a query from the repository name", () => {
    const root = { owner: "o", repo: "r", ref: "HEAD", path: "", isFile: false };
    expect(parseGitHubUrl("https://github.com/o/r#readme", "")).toEqual(root);
    expect(parseGitHubUrl("https://github.com/o/r?tab=readme-ov-file", "")).toEqual(root);
    expect(parseGitHubUrl("https://github.com/o/r.git", "")).toEqual(root);
  });

  it("keeps the branch of a tree link with no path", () => {
    const dev = { owner: "o", repo: "r", ref: "dev", path: "", isFile: false };
    expect(parseGitHubUrl("https://github.com/o/r/tree/dev", "")).toEqual(dev);
    expect(parseGitHubUrl("https://github.com/o/r/tree/dev/", "")).toEqual(dev);
  });

  it("still reads a file link", () => {
    expect(parseGitHubUrl("https://github.com/o/r/blob/main/a/b.md#top", "")).toEqual({
      owner: "o", repo: "r", ref: "main", path: "a/b.md", isFile: true,
    });
  });
});
