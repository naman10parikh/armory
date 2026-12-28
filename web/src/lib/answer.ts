// Plain-text rendering of an ask result, for the channels that have no DOM: email and SMS/WhatsApp.
// Same picks the /ask page shows, same Score, same install command — rendered as text a phone and a
// mail client both display correctly. No markdown (an SMS shows the asterisks), no emoji, and labels
// rather than sentences (web/COPY.md §1 R1/R5/R9).
import { isWarning } from "@/lib/format";
import { installCommand } from "@/lib/install-targets";
import type { AskItem } from "@/lib/ask-core";

/** The public site. The one place a channel reply points a reader back to. */
export const SITE = "https://armory-murex.vercel.app";

/** Email fits a list; a text message does not. Both caps are hard. */
const EMAIL_PICKS = 5;
const SMS_PICKS = 3;
/** Three segments is the most a single answer should cost. A segment of a longer message holds 153 chars in the
 *  GSM alphabet, but one char outside it (a middle dot, an ellipsis, a curly quote) turns the whole message into
 *  UCS-2, at 67 a segment. The few GSM_PAIR chars count twice. */
const SMS_SEGMENTS = 3;
const GSM = /^[\w \n@£$¥èéùìòÇØøÅåΔΦΓΛΩΠΨΣΘΞÆæßÉ!"#¤%&'()*+,\-./:;<=>?¡ÄÖÑÜ§¿äöñüà^{}[\]~|€\\]*$/;
const GSM_PAIR = /[\^{}[\]~|€\\]/g;
const smsMax = (text: string): number =>
  GSM.test(text) ? SMS_SEGMENTS * 153 - (text.match(GSM_PAIR)?.length ?? 0) : SMS_SEGMENTS * 67;

export type Channel = "email" | "sms";

/** COPY.md §2 — a missing Score is `Unmeasured`, never a guessed number or a bare dash in prose. */
const score = (v: number | null): string => (v == null ? "Unmeasured" : v.toFixed(1));

/** One line of description, cut at a word boundary. Email gets prose room; SMS carries none at all. */
function oneLine(text: string, max: number): string {
  const t = (text ?? "").trim().replace(/\s+/g, " ");
  if (t.length <= max) return t;
  const cut = t.slice(0, max);
  const at = cut.lastIndexOf(" ");
  return `${(at > max / 2 ? cut.slice(0, at) : cut).replace(/[\s.,;:–—-]+$/, "")}…`;
}

// Name (Score) · description, then the two copyable strings on their own lines so no mail client
// wraps a command or a URL mid-token.
function emailPick(item: AskItem, i: number): string {
  // Known malware is named to warn of it: its words, and no command or link to follow.
  if (isWarning(item.desc)) return `${i + 1}. ${item.title || item.name} · ${oneLine(item.desc, 110)}`;
  const head = `${i + 1}. ${item.title || item.name} (${score(item.universal)})`;
  const lines = [item.desc ? `${head} · ${oneLine(item.desc, 110)}` : head];
  // The command only where `armory install` places something; otherwise say so, and the source follows.
  lines.push(item.installable ? `   ${installCommand(item.name, "claude")}` : "   No one-command install. Set it up from the source:");
  if (item.url) lines.push(`   ${item.url}`);
  return lines.join("\n");
}

function renderEmail(items: AskItem[], q: string): string {
  // q is the subject and the whole body of the mail: echo one short line of it, as the text reply does.
  const head = `Armory · ${oneLine(q, 60)}`;
  const footer = `Ask · ${SITE}/ask`;
  if (items.length === 0) {
    return [head, "", "No Results · Broaden the query", "", footer].join("\n");
  }
  const picks = items.slice(0, EMAIL_PICKS);
  return [
    `${head} · ${picks.length} Picks`,
    "",
    picks.map(emailPick).join("\n\n"),
    "",
    footer,
  ].join("\n");
}

function renderSms(items: AskItem[], q: string): string {
  // The query is echoed only when it is GSM text: one curly quote in it would more than double the cost.
  const echo = oneLine(q, 60).replace(/…/g, "...");
  const head = GSM.test(echo) ? `Armory: ${echo}` : "Armory";
  if (items.length === 0) return `${head}\nNo Results: ${SITE}/ask`;

  // Name + Score + link only. Drop picks from the end until the whole message fits one budget —
  // a truncated URL is a broken URL, so the cut lands between picks, never inside one.
  const lines = items
    .slice(0, SMS_PICKS)
    .map((it, i) => `${i + 1}. ${it.title || it.name}${isWarning(it.desc) ? ": DO NOT INSTALL" : ` ${score(it.universal)}${it.url ? ` ${it.url}` : ""}`}`);
  const text = (): string => [head, ...lines].join("\n");
  while (lines.length > 1 && text().length > smsMax(text())) lines.pop();
  return text().slice(0, smsMax(text()));
}

/** Render one answer for one channel. Pure — no I/O, no secrets, no network. */
export function renderAnswer(items: AskItem[], q: string, opts: { channel: Channel }): string {
  return opts.channel === "sms" ? renderSms(items, q) : renderEmail(items, q);
}
