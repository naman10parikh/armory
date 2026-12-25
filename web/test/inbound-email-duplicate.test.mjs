// POST /api/inbound/email answers one event once, however often AgentMail delivers it. next/server, the catalog
// search and AgentMail's send endpoint are stubbed, so nothing is installed, read or sent.
// Node strips the TypeScript: run with Node 22.6 or newer and --experimental-strip-types, or plain node from 23.6.
import { test } from "node:test";
import assert from "node:assert/strict";
import { createHmac } from "node:crypto";
import { register } from "node:module";

const js = (code) => `data:text/javascript,${encodeURIComponent(code)}`;
const stubs = {
  "next/server": js("export class NextResponse extends Response {}"),
  // Each search finds another pick, as Gemini may, so a second answer to one event has another text.
  "@/lib/ask-core": js("let n = 0; export const askCatalog = async () => ({ items: [{ name: 'pick-' + (n += 1), universal: null, installable: false }] });"),
};
register("./resolve-ts.mjs", import.meta.url);
register(js(`const stubs = ${JSON.stringify(stubs)};
export const resolve = (s, c, next) => (stubs[s] ? { url: stubs[s], shortCircuit: true } : next(s, c));`));
const { POST } = await import("../src/app/api/inbound/email/route.ts");

process.env.AGENTMAIL_WEBHOOK_SECRET = `whsec_${Buffer.from("test").toString("base64")}`;
process.env.AGENTMAIL_API_KEY = "test";

// AgentMail's documented rule: a key that has sent never sends again. The same body gets the first result, another
// body gets a 409, and a key with a character outside the allowed set gets a 400.
function agentMail(failures = 0) {
  const byKey = new Map();
  const emails = [];
  globalThis.fetch = async (_url, init) => {
    if (failures > 0) { failures -= 1; return new Response("", { status: 503 }); }
    const key = new Headers(init.headers).get("idempotency-key");
    if (key !== null && !/^[A-Za-z0-9\-._~]{1,256}$/.test(key)) return new Response("", { status: 400 });
    if (key !== null && byKey.has(key)) return new Response("{}", { status: byKey.get(key) === init.body ? 200 : 409 });
    if (key !== null) byKey.set(key, init.body);
    emails.push(init.body);
    return Response.json({});
  };
  return emails;
}

function post(id) {
  const message = { inbox_id: "armory@agentmail.to", from: "jane@example.com", subject: "browser mcp", text: "" };
  const raw = JSON.stringify({ type: "event", event_type: "message.received", event_id: id, message });
  const ts = String(Math.floor(Date.now() / 1000));
  const sig = createHmac("sha256", Buffer.from("test")).update(`${id}.${ts}.${raw}`).digest("base64");
  const headers = { "svix-id": id, "svix-timestamp": ts, "svix-signature": `v1,${sig}` };
  return POST(new Request("https://armory.test/api/inbound/email", { method: "POST", headers, body: raw }));
}

test("inbound email: the same event delivered twice sends one answer", async () => {
  const emails = agentMail();
  await post("evt_1");
  const again = await post("evt_1");
  assert.equal(emails.length, 1);
  assert.equal(again.status, 200, "already answered, so AgentMail stops asking");
  await post("evt_2");
  assert.equal(emails.length, 2, "another event is answered");
});

test("inbound email: an event whose send failed can be answered on the next delivery", async () => {
  const emails = agentMail(1);
  await post("evt_3");
  const again = await post("evt_3");
  assert.equal((await again.json()).answered, true);
  assert.equal(emails.length, 1);
});

test("inbound email: an event id with other characters still gets an answer", async () => {
  const emails = agentMail();
  await post("evt:4/a");
  assert.equal(emails.length, 1);
});
