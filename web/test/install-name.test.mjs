// A name two types share installs one row (cli/src/install.ts resolveComponent), so only that row may offer the
// command. Node strips the TypeScript: run with Node 22.6 or newer and --experimental-strip-types, or plain node
// from 23.6.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { installRows } from "../src/lib/install-name.ts";

const read = (path) => readFileSync(new URL(`../src/${path}`, import.meta.url), "utf8");

test("installRows: a repeated name belongs to the row with the most stars, else the first in the catalog", () => {
  const platform = { name: "langfuse", type: "observability", stars: 38882 };
  const skill = { name: "langfuse", type: "skills", stars: null };
  const rule = { name: "python-testing", type: "claudemd-rules", stars: null };
  const twin = { name: "python-testing", type: "skills", stars: null };
  const alone = { name: "cpp-pro", type: "subagents", stars: null };
  assert.deepEqual([...installRows([platform, skill, rule, twin, alone])], [platform, rule, alone]);
  assert.deepEqual([...installRows([skill, platform])], [platform]);
  assert.equal(installRows([]).size, 0);
});

// These files need the bundler or the catalog, so this reads the source: every place that offers the command asks.
test("the board, the rank API and the answers ask installRows, and both card lists pass the board's answer", () => {
  for (const path of ["lib/rows.ts", "app/api/rank/route.ts", "lib/ask-core.ts"]) assert.match(read(path), /installRows\(cat\.components/, path);
  for (const path of ["app/browse/page.tsx", "app/e/[type]/[slug]/page.tsx"]) {
    assert.match(read(path), /<ComponentCard[^>]*\sinstallable=\{/, path);
  }
});
