// The Stack Builder's selects follow the page's picks (web/src/components/stack-builder.tsx). Reset, Back and the nav
// link are client navigations: the page renders again and the selects stay mounted, and React reads defaultValue at
// mount only. There is no DOM library here, so this compiles the component with the site's own TypeScript (install
// web's packages first) and mounts its select on a stand-in with React's rules for refs, effects and defaultValue.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { createRequire } from "node:module";

const ts = createRequire(import.meta.url)("typescript");
const src = readFileSync(new URL("../src/components/stack-builder.tsx", import.meta.url), "utf8");
const { outputText } = ts.transpileModule(src, {
  compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022, jsx: ts.JsxEmit.ReactJSX },
});

function mount(props) {
  const slots = [];
  let i = 0;
  let effects = [];
  const react = {
    useRef: (init) => (slots[i++] ??= { current: init }),
    useEffect: (fn, deps) => {
      const prev = slots[i];
      if (!prev || !deps || deps.some((d, n) => !Object.is(d, prev[n]))) effects.push(fn);
      slots[i++] = deps ?? [];
    },
  };
  const jsx = (type, p, key) => ({ type, props: p, key });
  const modules = { react, "react/jsx-runtime": { jsx, jsxs: jsx, Fragment: "fragment" } };
  const exports = {};
  new Function("require", "exports", outputText)((id) => modules[id] ?? {}, exports);

  let node = null;
  let key;
  const render = (p) => {
    i = 0;
    effects = [];
    const el = exports.PickSelect(p);
    assert.equal(el.type, "select");
    if (!node || el.key !== key) node = { value: el.props.defaultValue }; // a mount, or a remount on a new key
    if ("value" in el.props) node.value = el.props.value;
    key = el.key;
    if (el.props.ref) el.props.ref.current = node;
    for (const fn of effects) fn();
    return node;
  };
  render(props);
  return { render, select: () => node };
}

const props = (value) => ({
  name: "memory",
  label: "Memory",
  value,
  options: [
    { value: "the-pick", label: "The pick", group: "The pick" },
    { value: "runner-up", label: "Runner-up", group: "Runners-up" },
  ],
});

test("PickSelect: after Reset the select shows the pick the page shows", () => {
  const page = mount(props("the-pick"));
  assert.equal(page.select().value, "the-pick");
  page.select().value = "runner-up"; // the reader's change, which submits the form
  page.render(props("runner-up"));
  assert.equal(page.select().value, "runner-up");
  page.render(props("the-pick")); // Reset
  assert.equal(page.select().value, "the-pick");
});
