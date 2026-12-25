// The email reply (web/src/lib/answer.ts) names the question in one short line. The question is the subject and the
// whole body of a mail (web/src/app/api/inbound/email/route.ts), so it is cut, never sent back whole.
import { test } from "node:test";
import assert from "node:assert/strict";
import { register } from "node:module";

register("./resolve-ts.mjs", import.meta.url);
const { renderAnswer } = await import("../src/lib/answer.ts");

const item = {
  name: "gh", component: "cli", domain: "github-vcs", vertical: null, url: "https://github.com/cli/cli", universal: 90,
  primary: null, desc: "GitHub from the terminal.", verified: false, contributor: null, installable: false,
  signals: { stars: 1, usage: null, tested: null, mentions: null },
};
const mail = `Browser tools ${"please find a tool for my team\n".repeat(40)}LAST LINE OF THE MAIL`;

test("email reply: a long mail is echoed as one short line, with or without picks", () => {
  for (const items of [[item], []]) {
    const text = renderAnswer(items, mail, { channel: "email" });
    const [head] = text.split("\n");
    assert.ok(head.startsWith("Armory · Browser tools please find"), head);
    assert.ok(head.length < 100, `heading is ${head.length} characters`);
    assert.ok(!text.includes("LAST LINE OF THE MAIL"));
  }
  assert.ok(renderAnswer([item], mail, { channel: "email" }).split("\n")[0].endsWith("· 1 Picks"));
});

test("email reply: a short question is still echoed whole", () => {
  assert.ok(renderAnswer([item], "browser testing", { channel: "email" }).startsWith("Armory · browser testing · 1 Picks"));
});
