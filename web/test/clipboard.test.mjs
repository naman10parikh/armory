// copyText (web/src/lib/clipboard.ts) resolves only when a copy happened: execCommand reports a refusal by returning
// false, and the install button used to say "Copied" anyway. Node strips the TypeScript: run with Node 22.6 or newer
// and --experimental-strip-types, or plain node from 23.6.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { copyText } from "../src/lib/clipboard.ts";

function browser({ asyncWorks, execWorks }) {
  const state = { attached: 0, execCalls: 0 };
  const define = (name, value) => Object.defineProperty(globalThis, name, { value, configurable: true, writable: true });
  define("navigator", {
    clipboard: { writeText: async () => { if (!asyncWorks) throw new Error("NotAllowedError"); } },
  });
  define("document", {
    createElement: () => ({ style: {}, value: "", select() {} }),
    body: { appendChild: () => { state.attached++; }, removeChild: () => { state.attached--; } },
    execCommand: () => { state.execCalls++; return execWorks; },
  });
  return state;
}

test("copyText: rejects when the browser refuses both ways, and leaves no textarea behind", async () => {
  const state = browser({ asyncWorks: false, execWorks: false });
  await assert.rejects(copyText("armory install exa --cli claude"), /refused/);
  assert.equal(state.execCalls, 1);
  assert.equal(state.attached, 0);
});

test("copyText: resolves when either way works", async () => {
  const fallback = browser({ asyncWorks: false, execWorks: true });
  await copyText("x");
  assert.equal(fallback.execCalls, 1);
  assert.equal(fallback.attached, 0);
  const direct = browser({ asyncWorks: true, execWorks: false });
  await copyText("x");
  assert.equal(direct.execCalls, 0);
});

test("copyText: the install button copies through it", () => {
  const src = readFileSync(new URL("../src/components/copy-command.tsx", import.meta.url), "utf8");
  assert.ok(src.includes("await copyText(command)"));
  assert.ok(!src.includes("execCommand"));
});
