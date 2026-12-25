// A text reply costs at most three SMS segments (web/src/lib/answer.ts). One character outside the GSM alphabet
// turns the whole message into UCS-2, where a segment holds 67 characters and not 153. Node strips the TypeScript:
// run with Node 22.6 or newer and --experimental-strip-types, or plain node from 23.6.
import { test } from "node:test";
import assert from "node:assert/strict";
import { register } from "node:module";

register("./resolve-ts.mjs", import.meta.url);
const { renderAnswer } = await import("../src/lib/answer.ts");

// Plain ASCII without the backtick is all in the GSM alphabet, and these fixtures use none of the double-cost characters.
const segments = (s) => {
  const [one, many] = /^[\n\x20-\x5f\x61-\x7e]*$/.test(s) ? [160, 153] : [70, 67];
  return s.length <= one ? 1 : Math.ceil(s.length / many);
};
const item = (name) => ({ name, url: `https://github.com/example-organization/${name}`, universal: 87.1, desc: "", installable: true });
const items = ["browser-testing-one", "browser-testing-two", "browser-testing-three"].map(item);
const sms = (rows, q) => renderAnswer(rows, q, { channel: "sms" });

test("sms: three ordinary picks fit in three segments, whatever the query holds", () => {
  for (const q of [
    "browser testing",
    "browser testing for a small web team that ships every single week", // cut at 60 characters
    "what\u2019s good for browser testing", // the curly quote a phone types
  ]) {
    const out = sms(items, q);
    assert.ok(segments(out) <= 3, `${segments(out)} segments for: ${q}`);
    for (const it of items) assert.ok(out.includes(it.url), `${it.url} is whole for: ${q}`);
  }
});

test("sms: a title outside the GSM alphabet drops picks, never the budget", () => {
  const out = sms(items.map((it) => ({ ...it, title: "\u6d4f\u89c8\u5668" })), "browser testing");
  assert.ok(segments(out) <= 3, `${segments(out)} segments`);
  assert.ok(out.includes(items[0].url));
});

test("sms: no results is one segment", () => {
  assert.equal(segments(sms([], "browser testing")), 1);
});
