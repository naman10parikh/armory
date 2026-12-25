// POST /api/inbound/email never answers an automatic message or its own inbox, or two machines would write to each
// other for ever. next/server and the catalog search are stubbed, so nothing is installed, read or sent.
// Node strips the TypeScript: run with Node 22.6 or newer and --experimental-strip-types, or plain node from 23.6.
import { test } from "node:test";
import assert from "node:assert/strict";
import { createHmac } from "node:crypto";
import { register } from "node:module";

const js = (code) => `data:text/javascript,${encodeURIComponent(code)}`;
const stubs = {
  "next/server": js("export class NextResponse extends Response {}"),
  "@/lib/ask-core": js("export const askCatalog = async () => ({ items: [] });"),
};
register("./resolve-ts.mjs", import.meta.url);
register(js(`const stubs = ${JSON.stringify(stubs)};
export const resolve = (s, c, next) => (stubs[s] ? { url: stubs[s], shortCircuit: true } : next(s, c));`));
const { POST } = await import("../src/app/api/inbound/email/route.ts");

process.env.AGENTMAIL_WEBHOOK_SECRET = `whsec_${Buffer.from("test").toString("base64")}`;
process.env.AGENTMAIL_API_KEY = "test";
let sent = 0;
globalThis.fetch = async () => { sent += 1; return Response.json({}); };

function post(id, message) {
  const raw = JSON.stringify({ type: "event", event_type: "message.received", event_id: id, message });
  const ts = String(Math.floor(Date.now() / 1000));
  const sig = createHmac("sha256", Buffer.from("test")).update(`${id}.${ts}.${raw}`).digest("base64");
  const headers = { "svix-id": id, "svix-timestamp": ts, "svix-signature": `v1,${sig}` };
  return POST(new Request("https://armory.test/api/inbound/email", { method: "POST", headers, body: raw }));
}
const mail = { inbox_id: "armory@agentmail.to", from: "Desk <desk@example.com>", subject: "browser mcp", text: "" };

test("inbound email: an automatic message gets no answer", async () => {
  sent = 0;
  const res = await post("loop-1", { ...mail, headers: { "Auto-Submitted": "auto-replied" } });
  assert.equal(sent, 0);
  assert.equal((await res.json()).answered, false);
});

test("inbound email: a message from the inbox itself gets no answer", async () => {
  sent = 0;
  await post("loop-2", { ...mail, from: "Armory <Armory@agentmail.to>" });
  assert.equal(sent, 0);
});

test("inbound email: a person's message is still answered", async () => {
  sent = 0;
  const res = await post("loop-3", { ...mail, headers: { "Auto-Submitted": "no" } });
  assert.equal(sent, 1);
  assert.equal((await res.json()).answered, true);
});
