// POST /api/inbound/email — Armory answers its own inbox.
//
// AgentMail POSTs here on `message.received`; we run the question through the SAME pipeline as
// /api/ask (`askCatalog`), render the picks as plain text (`renderAnswer`), and send that back through
// AgentMail's REST API. No model call of our own beyond the one /ask already makes.
//
// PAYLOAD SHAPE — sourced from the AgentMail docs:
//   https://docs.agentmail.to/events            (message.received: {type, event_type, event_id,
//                                                message: {inbox_id, thread_id, message_id, from, to,
//                                                subject, text, html, …}, thread})
//   https://docs.agentmail.to/api-reference/inboxes/messages/send  (the send endpoint below)
// The docs render `from` at the message level; AgentMail's Python SDK exposes the same field as `from_`
// (`from` is a Python keyword). We could not confirm which spelling crosses the wire, so we accept
// BOTH — and we accept the message object at the top level or under `message` / `data`, so a webhook
// wrapper of any of those three shapes is understood. Everything else is ignored.
import { createHmac, timingSafeEqual } from "node:crypto";
import { NextResponse } from "next/server";
import { askCatalog } from "@/lib/ask-core";
import { renderAnswer } from "@/lib/answer";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/** Up to 5 picks go in an email (web/src/lib/answer.ts EMAIL_PICKS). */
const LIMIT = 5;
const AGENTMAIL_API = "https://api.agentmail.to/v0";
/** The inbox to reply from. The webhook names the inbox that received the mail, so that wins; this is
 *  the fallback when the payload omits it and `ARMORY_INBOX` is unset. */
const DEFAULT_INBOX = "armory@agentmail.to";

interface Inbound {
  from: string;
  subject: string;
  text: string;
  inbox: string;
  /** Sent by a machine (RFC 3834), e.g. an out-of-office reply or a bounce. Answering one can loop for ever. */
  automatic: boolean;
}

const str = (v: unknown): string => (typeof v === "string" ? v.trim() : "");

/**
 * `Jane Doe <jane@example.com>` → `jane@example.com`. A bare address passes through unchanged. The name is the
 * sender's own text and can hold an address too (`"<joe@example.net>" <jane@example.com>`), so only brackets at the
 * end count, and anything but one plain address comes back empty: an answer to it could reach a stranger.
 */
function addressOf(from: string): string {
  const bare = from.replace(/\([^()]*\)/g, " ").trim(); // a comment: `jane@example.com (Jane Doe)`
  const address = /<([^<>]*)>$/.exec(bare)?.[1].trim() ?? bare;
  return /^[^\s<>(),:;"@]+@[^\s<>(),:;"@]+$/.test(address) ? address : "";
}

/** True when an `Auto-Submitted` header says anything but `no`. */
function isAutomatic(headers: unknown): boolean {
  if (typeof headers !== "object" || headers === null) return false;
  return Object.entries(headers).some(([k, v]) => k.toLowerCase() === "auto-submitted" && /^(?!no\b)./i.test(str(v)));
}

/** Find the message object wherever the webhook put it, then read the fields we need. */
function parseInbound(body: unknown): Inbound {
  const root = (body ?? {}) as Record<string, unknown>;
  const nested = [root.message, root.data, root].find(
    (c): c is Record<string, unknown> => typeof c === "object" && c !== null,
  );
  const m = nested ?? {};
  return {
    from: addressOf(str(m.from) || str(m.from_) || str(root.from) || str(root.from_)),
    subject: str(m.subject) || str(root.subject),
    // extracted_text is the new part only; `text` repeats the quoted thread, which would drown a second question.
    text: str(m.extracted_text) || str(m.text) || str(root.text),
    inbox: str(m.inbox_id) || str(root.inbox_id) || str(process.env.ARMORY_INBOX) || DEFAULT_INBOX,
    automatic: isAutomatic(m.headers),
  };
}

/** Send the answer. Returns null on success, or the reason it failed (never the key). */
async function sendReply(
  inbox: string,
  to: string,
  subject: string,
  text: string,
  key: string,
  event: string,
): Promise<string | null> {
  try {
    const res = await fetch(`${AGENTMAIL_API}/inboxes/${encodeURIComponent(inbox)}/messages/send`, {
      method: "POST",
      headers: {
        authorization: `Bearer ${key}`,
        "content-type": "application/json",
        // AgentMail sends one email per key (https://docs.agentmail.to/idempotency). It allows only these characters.
        "idempotency-key": event.replace(/[^\w.~-]/g, "-").slice(0, 256),
      },
      body: JSON.stringify({ to, subject, text }),
    });
    if (!res.ok) return `agentmail http ${res.status}`;
    return null;
  } catch (err) {
    return `agentmail request failed: ${err instanceof Error ? err.message : String(err)}`;
  }
}

/**
 * Svix signature check (what AgentMail signs its webhooks with): `svix-signature` carries one or more
 * `v1,<base64>` values of HMAC-SHA256(`${id}.${timestamp}.${rawBody}`) keyed by the base64 secret after
 * `whsec_`. Timestamps older than 5 minutes are rejected (replay). Returns null when valid, else the reason.
 */
function verifySvix(headers: Headers, raw: string, secret: string): string | null {
  const id = headers.get("svix-id");
  const ts = headers.get("svix-timestamp");
  const sigs = headers.get("svix-signature");
  if (!id || !ts || !sigs) return "missing svix headers";
  const age = Math.abs(Date.now() / 1000 - Number(ts));
  if (!Number.isFinite(age) || age > 300) return "stale svix timestamp";
  const key = Buffer.from(secret.replace(/^whsec_/, ""), "base64");
  const expected = Buffer.from(createHmac("sha256", key).update(`${id}.${ts}.${raw}`).digest("base64"));
  const ok = sigs.split(" ").some((s) => {
    const v = Buffer.from(s.split(",")[1] ?? ""); // compared as bytes: a letter such as é takes two, and unequal lengths throw
    return v.length === expected.length && timingSafeEqual(v, expected);
  });
  return ok ? null : "invalid svix signature";
}

export async function POST(req: Request): Promise<NextResponse> {
  const raw = await req.text();
  const dry = new URL(req.url).searchParams.get("dry") === "1";

  // A reply is an OUTBOUND EMAIL to whatever address the payload names. Without a verified sender this
  // route is an open relay, so: no webhook secret → never send (compute the answer, report why);
  // secret set → every non-dry request must carry a valid Svix signature.
  const secret = process.env.AGENTMAIL_WEBHOOK_SECRET;
  const signature = secret ? verifySvix(req.headers, raw, secret) : "AGENTMAIL_WEBHOOK_SECRET not set";
  if (signature && !dry) {
    if (secret) return NextResponse.json({ answered: false, reason: signature }, { status: 401 });
  }

  let body: unknown = null;
  try {
    body = raw ? JSON.parse(raw) : null;
  } catch {
    body = null; // Intentionally silent: a malformed body yields an empty question, answered below.
  }

  const inbound = parseInbound(body);
  // Subject carries the intent in most mail; the body refines it. Both feed the one query.
  const q = [inbound.subject, inbound.text].filter(Boolean).join(" ").trim();
  // AgentMail waits 15 seconds and then delivers the event again, so a slow Gemini must leave time to send.
  const { items } = await askCatalog(q, LIMIT, 8_000);
  const reply = renderAnswer(items, q || inbound.subject, { channel: "email" });
  const picks = Math.min(items.length, LIMIT);

  // `?dry=1` — compute and show the answer, send nothing. The way to exercise this route in dev.
  if (dry) {
    return NextResponse.json({ answered: false, reason: "dry", to: inbound.from, picks, reply });
  }
  if (signature) {
    // Unsigned because no secret is configured: answer computed, nothing sent, and say so.
    return NextResponse.json({ answered: false, reason: signature, reply });
  }

  const key = process.env.AGENTMAIL_API_KEY;
  if (!key) {
    return NextResponse.json({ answered: false, reason: "AGENTMAIL_API_KEY not set", reply });
  }
  // Never answer a machine or this inbox itself: each answer would bring the next message.
  if (inbound.automatic || inbound.from.toLowerCase() === inbound.inbox.toLowerCase()) {
    return NextResponse.json({ answered: false, reason: "automatic message", reply });
  }
  if (!inbound.from) {
    return NextResponse.json({ answered: false, reason: "no sender in payload", reply });
  }

  const subject = inbound.subject ? `Re: ${inbound.subject}` : "Armory";
  // AgentMail delivers at least once, with the same event_id each time, so the id keeps it to one answer.
  const event = str((body as { event_id?: unknown } | null)?.event_id) || str(req.headers.get("svix-id"));
  const failure = await sendReply(inbound.inbox, inbound.from, subject, reply, key, event);
  if (failure) {
    console.warn("[api/inbound/email] send failed:", failure);
    // AgentMail delivers the event again only after a non-2xx, so say so when trying later can work.
    const status = /^agentmail http (429|5\d\d)$/.test(failure) ? 502 : 200;
    return NextResponse.json({ answered: false, reason: failure, reply }, { status });
  }
  return NextResponse.json({ answered: true, to: inbound.from, picks });
}

export function GET(): NextResponse {
  return NextResponse.json({ error: "POST an AgentMail message.received webhook here" }, { status: 405 });
}
