// The Related section of a detail page (web/src/lib/related.ts). Node strips the TypeScript: run with Node 22.6 or
// newer and --experimental-strip-types, or plain node from 23.6.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { relatedTo } from "../src/lib/related.ts";

const server = { type: "mcps", name: "cloud-architect", related: [] };
const agent = { type: "subagents", name: "cloud-architect", related: [] };
const other = { type: "mcps", name: "only-a-server", related: [] };
const me = { type: "subagents", name: "windows-infra-admin", related: ["cloud-architect", "only-a-server", "missing"] };

test("relatedTo: a repeated name is the row of the same type, else any row with the name; a missing one is left out", () => {
  assert.deepEqual(relatedTo(me, [server, other, agent, me]), [agent, other]);
});

test("the detail page finds its related rows through relatedTo", () => {
  const page = readFileSync(new URL("../src/app/e/[type]/[slug]/page.tsx", import.meta.url), "utf8");
  assert.match(page, /relatedTo\(component, allComponents\)/);
});
