// Ask (web/src/app/ask/page.tsx) follows its URL: the nav's Ask link clears it, Back asks again, and the page's own
// URL writes never ask twice. The page is TSX, so the test runs its own code, cut from the file, with a small stand-in
// for React's hooks. Needs Node 22.13 or newer (stripTypeScriptTypes).
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { stripTypeScriptTypes } from "node:module";

const page = readFileSync(new URL("../src/app/ask/page.tsx", import.meta.url), "utf8");
const from = page.indexOf("  const latest = useRef(0);");
const to = page.indexOf("  const degraded =");
assert.ok(from > 0 && to > from, "the request code was found");
const logic = stripTypeScriptTypes(page.slice(from, to));
const settle = () => new Promise((r) => setImmediate(r));

function open(start) {
  let url = start;
  let at = 0;
  let effects = [];
  const params = () => new URLSearchParams(url.split("?")[1] ?? "");
  const state = { q: params().get("q") || "", data: null, err: "", loading: false };
  const calls = [];
  const hooks = [];
  const changed = (a, b) => !a || a.some((v, i) => !Object.is(v, b[i]));
  const router = { replace: (next) => { url = next; } };
  const env = {
    useRef: (v) => (hooks[at++] ??= { current: v }),
    useCallback: (fn, deps) => {
      const i = at++;
      if (changed(hooks[i]?.deps, deps)) hooks[i] = { fn, deps };
      return hooks[i].fn;
    },
    useEffect: (fn, deps) => {
      const i = at++;
      if (changed(hooks[i]?.deps, deps)) effects.push(fn);
      hooks[i] = { deps };
    },
    router,
    pathname: "/ask",
    searchParams: null,
    q: "",
    setQ: (v) => { state.q = v; },
    setData: (v) => { state.data = v; },
    setErr: (v) => { state.err = v; },
    setLoading: (v) => { state.loading = v; },
    fetch: (_, init) => new Promise((resolve) => {
      calls.push({ q: JSON.parse(init.body).q, answer: (d) => resolve({ ok: true, json: async () => d }) });
    }),
  };
  const body = new Function("env", `const { ${Object.keys(env).join(", ")} } = env;\n${logic}\nreturn { ask, reset };`);
  const p = { state, calls };
  p.render = () => {
    at = 0;
    effects = [];
    Object.assign(p, body({ ...env, q: state.q, searchParams: params() }));
    for (const run of effects) run();
  };
  p.go = (next) => { url = next; p.render(); };
  p.render();
  return p;
}

test("ask: the nav's Ask link clears the page, and Back asks the earlier query again", async () => {
  const p = open("/ask?q=memory");
  p.calls[0].answer({ items: ["letta"] });
  await settle();
  p.render();
  assert.deepEqual(p.state.data, { items: ["letta"] });

  p.go("/ask");
  assert.equal(p.state.q, "");
  assert.equal(p.state.data, null);
  assert.equal(p.calls.length, 1);

  p.go("/ask?q=memory");
  assert.equal(p.state.q, "memory");
  assert.deepEqual(p.calls.map((c) => c.q), ["memory", "memory"]);
});

test("ask: leaving a query before it answers drops the late answer", async () => {
  const p = open("/ask?q=memory");
  p.render();
  p.go("/ask");
  p.calls[0].answer({ items: ["letta"] });
  await settle();
  assert.equal(p.state.data, null);
  assert.equal(p.state.loading, false);
});

test("ask: the page's own URL writes ask once each", () => {
  const p = open("/ask");
  p.ask("browser");
  p.render();
  p.ask("evals");
  p.render();
  p.reset();
  p.render();
  assert.deepEqual(p.calls.map((c) => c.q), ["browser", "evals"]);
  assert.equal(p.state.q, "");
});
