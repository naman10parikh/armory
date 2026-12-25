// POST /api/inbound/sms answers with keyword matches before Twilio stops waiting (15 seconds), even when Gemini hangs.
// next/server and the install check are stubbed, and the clock is node:test's, so nothing is installed or waited for.
// Node strips the TypeScript: run with Node 22.6 or newer and --experimental-strip-types, or plain node from 23.6.
import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, writeFileSync } from "node:fs";
import { register } from "node:module";
import { tmpdir } from "node:os";
import { join } from "node:path";

const js = (code) => `data:text/javascript,${encodeURIComponent(code)}`;
const stubs = {
  "next/server": js("export class NextResponse extends Response {}"),
  "./installable": js("export const isInstallable = () => false;"),
};
register("./resolve-ts.mjs", import.meta.url);
register(js(`const stubs = ${JSON.stringify(stubs)};
export const resolve = (s, c, next) => (stubs[s] ? { url: stubs[s], shortCircuit: true } : next(s, c));`));
const { POST } = await import("../src/app/api/inbound/sms/route.ts");

// The search reads the catalog from the working directory.
const dir = mkdtempSync(join(tmpdir(), "armory-sms-"));
writeFileSync(join(dir, "catalog.json"), JSON.stringify({ components: [
  { name: "lantern", type: "mcps", description: "Drive a browser", stars: 10, source_url: "https://github.com/a/lantern" },
] }));
process.chdir(dir);

test("inbound sms: a Gemini call that hangs still leaves time for the keyword answer", async (t) => {
  t.mock.timers.enable({ apis: ["setTimeout"] });
  delete process.env.TWILIO_AUTH_TOKEN;
  process.env.GEMINI_API_KEY = "test";
  let called;
  const asked = new Promise((resolve) => { called = resolve; });
  // Gemini never answers; the request ends only when it is aborted.
  globalThis.fetch = (_url, { signal }) => new Promise((_, reject) => {
    signal.addEventListener("abort", () => reject(new Error("aborted")));
    called();
  });
  const pending = POST(new Request("https://armory.test/api/inbound/sms", {
    method: "POST", body: new URLSearchParams({ From: "+15550100", Body: "browser" }),
  }));
  await asked;
  t.mock.timers.tick(10_000);
  const soon = (async () => { for (let i = 0; i < 50; i += 1) await new Promise((r) => setImmediate(r)); return null; })();
  const res = await Promise.race([pending, soon]);
  assert.ok(res, "no answer 10 seconds in");
  assert.match(await res.text(), /lantern/);
});
