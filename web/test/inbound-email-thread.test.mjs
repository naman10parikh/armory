// POST /api/inbound/email searches for what the person just wrote, not for the answer quoted below it.
// next/server and the catalog search are stubbed, so nothing is installed, read or sent.
// Node strips the TypeScript: run with Node 22.6 or newer and --experimental-strip-types, or plain node from 23.6.
import { test } from "node:test";
import assert from "node:assert/strict";
import { register } from "node:module";

const js = (code) => `data:text/javascript,${encodeURIComponent(code)}`;
const stubs = {
  "next/server": js("export class NextResponse extends Response {}"),
  "@/lib/ask-core": js("export const askCatalog = async (q) => { globalThis.askedFor = q; return { items: [] }; };"),
};
register("./resolve-ts.mjs", import.meta.url);
register(js(`const stubs = ${JSON.stringify(stubs)};
export const resolve = (s, c, next) => (stubs[s] ? { url: stubs[s], shortCircuit: true } : next(s, c));`));
const { POST } = await import("../src/app/api/inbound/email/route.ts");

// ?dry=1 computes the answer and sends nothing.
const ask = (message) => POST(new Request("https://armory.test/api/inbound/email?dry=1", {
  method: "POST", body: JSON.stringify({ event_type: "message.received", message: { from: "jane@example.com", ...message } }),
}));
const quoted = "what about postgres?\n\nOn Monday Armory wrote:\n> 1. lantern (90.0) Drive a browser";

test("inbound email: a follow-up is searched without the quoted answer", async () => {
  await ask({ subject: "Re: databases", text: quoted, extracted_text: "what about postgres?" });
  assert.equal(globalThis.askedFor, "Re: databases what about postgres?");
});

test("inbound email: without extracted_text the whole text is still used", async () => {
  await ask({ subject: "", text: "browser mcp" });
  assert.equal(globalThis.askedFor, "browser mcp");
});
