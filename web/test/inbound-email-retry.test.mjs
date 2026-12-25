// POST /api/inbound/email asks AgentMail to deliver the event again when the answer could not be sent just now.
// next/server and the catalog search are stubbed, so nothing is installed, read or sent.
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

function post(id) {
  const message = { inbox_id: "armory@agentmail.to", from: "jane@example.com", subject: "browser mcp", text: "" };
  const raw = JSON.stringify({ type: "event", event_type: "message.received", event_id: id, message });
  const ts = String(Math.floor(Date.now() / 1000));
  const sig = createHmac("sha256", Buffer.from("test")).update(`${id}.${ts}.${raw}`).digest("base64");
  const headers = { "svix-id": id, "svix-timestamp": ts, "svix-signature": `v1,${sig}` };
  return POST(new Request("https://armory.test/api/inbound/email", { method: "POST", headers, body: raw }));
}

test("inbound email: a send refused for now is not reported as handled", async () => {
  for (const status of [429, 503]) {
    globalThis.fetch = async () => new Response("", { status });
    const res = await post(`retry-${status}`);
    assert.equal(res.status, 502, `AgentMail said ${status}`);
    assert.equal((await res.json()).answered, false);
  }
});

test("inbound email: a send refused for good is not asked for again", async () => {
  globalThis.fetch = async () => new Response("", { status: 403 });
  assert.equal((await post("retry-403")).status, 200);
});
