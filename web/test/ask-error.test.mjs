// Ask (web/src/app/ask/page.tsx): a query that fails never leaves an earlier query's answer on the page. The page is
// TSX, so the test runs its own request code, cut from the file, with stand-ins for React and fetch.
// Needs Node 22.13 or newer (stripTypeScriptTypes).
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { stripTypeScriptTypes } from "node:module";

const page = readFileSync(new URL("../src/app/ask/page.tsx", import.meta.url), "utf8");
const from = page.indexOf("  const latest = useRef(0);");
const to = page.indexOf("  const degraded =");
assert.ok(from > 0 && to > from, "the request code was found");
const logic = stripTypeScriptTypes(page.slice(from, to));

test("ask: a failed query clears the earlier answer and shows the error", async () => {
  const state = { q: "", data: null, err: "", loading: false };
  const calls = [];
  const env = {
    useRef: (v) => ({ current: v }),
    useCallback: (fn) => fn,
    useEffect: () => {},
    router: { replace: () => {} },
    pathname: "/ask",
    searchParams: new URLSearchParams(),
    q: "",
    setQ: (v) => { state.q = v; },
    setData: (v) => { state.data = v; },
    setErr: (v) => { state.err = v; },
    setLoading: (v) => { state.loading = v; },
    fetch: () => new Promise((resolve, reject) => calls.push({ resolve, reject })),
  };
  const { ask } = new Function("env", `const { ${Object.keys(env).join(", ")} } = env;\n${logic}\nreturn { ask };`)(env);
  const settle = () => new Promise((r) => setImmediate(r));

  const answer = { ok: true, items: [{ name: "letta" }] };
  ask("agent memory");
  calls[0].resolve({ ok: true, json: async () => answer });
  await settle();
  assert.equal(state.data, answer);

  ask("test generation");
  calls[1].reject(new Error("down"));
  await settle();
  assert.equal(state.q, "test generation");
  assert.match(state.err, /down/);
  assert.equal(state.loading, false);
  assert.equal(state.data, null);
});
