// The Ask page keeps the newest query's answer when an earlier one arrives late. The page is a client component Node
// cannot load (JSX), so this runs its own `ask` callback, cut from the source, over stand-ins for the hooks and fetch.
// Needs Node 22.13 or newer (stripTypeScriptTypes).
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { stripTypeScriptTypes } from "node:module";

const src = readFileSync(new URL("../src/app/ask/page.tsx", import.meta.url), "utf8");
const OPEN = "const ask = useCallback(";
const from = src.indexOf(OPEN);
const to = src.indexOf("[pathname, router]", from);
assert.ok(from !== -1 && to !== -1, "the page defines ask as this test expects");
const callback = src.slice(from + OPEN.length, to).trim().replace(/,$/, "");
const js = stripTypeScriptTypes(`const ask = ${callback};`);

function page() {
  const state = { q: "", data: null, loading: false, err: "" };
  const answer = {};
  const fetch = (_url, init) =>
    new Promise((resolve) => {
      const { q } = JSON.parse(init.body);
      answer[q] = () => resolve({ json: async () => ({ summary: q }) });
    });
  const set = (key) => (value) => {
    state[key] = value;
  };
  const names = ["latest", "written", "setQ", "setData", "setLoading", "setErr", "router", "pathname", "fetch"];
  const values = [{ current: 0 }, { current: [] }, set("q"), set("data"), set("loading"), set("err"), { replace() {} }, "/ask", fetch];
  const ask = new Function(...names, `${js}\nreturn ask;`)(...values);
  return { state, answer, ask };
}
const settle = () => new Promise((resolve) => setTimeout(resolve, 0));

test("ask: a late answer to an earlier query does not replace the later query's answer", async () => {
  const { state, answer, ask } = page();
  ask("Browser Automation");
  ask("Agent Memory");
  answer["Agent Memory"]();
  await settle();
  answer["Browser Automation"]();
  await settle();
  assert.equal(state.q, "Agent Memory");
  assert.equal(state.data.summary, "Agent Memory");
  assert.equal(state.loading, false);
});

test("ask: an earlier answer does not end the loading state of the later query", async () => {
  const { state, answer, ask } = page();
  ask("Browser Automation");
  ask("Agent Memory");
  answer["Browser Automation"]();
  await settle();
  assert.equal(state.loading, true);
  assert.equal(state.data, null);
  answer["Agent Memory"]();
  await settle();
  assert.equal(state.loading, false);
  assert.equal(state.data.summary, "Agent Memory");
});
