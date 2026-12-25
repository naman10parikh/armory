// Smithery's use count is usage, never GitHub stars. Zero-dep (node:test), no network, no files touched.
import { test } from "node:test";
import assert from "node:assert/strict";
import { smitheryAdapter } from "./crawl-smithery.mjs";

test("smithery: a use count is kept on a Smithery page and never written as a GitHub repository's stars", () => {
  const adapter = smitheryAdapter();
  const starsOf = (raw) => adapter.toComponent(raw).frontmatter.stars;
  const server = { displayName: "Acme Tools", qualifiedName: "@acme/tools", description: "Tools", useCount: 9000 };
  assert.equal(starsOf({ ...server, homepage: "https://github.com/acme/tools" }), null);
  assert.equal(starsOf(server), 9000, "a Smithery page keeps its usage");
});
