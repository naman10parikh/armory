// A note's body on its detail page (web/src/lib/note-html.ts): crawled text never becomes live HTML. Needs the site's
// packages (marked). Node strips the TypeScript: run with Node 22.6 or newer and --experimental-strip-types, or
// plain node from 23.6.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { noteHtml } from "../src/lib/note-html.ts";

test("note-html: HTML in a crawled description prints as text, inline and as a block", () => {
  for (const md of [
    "Reads files. <img src=x onerror=alert(1)>",
    "<img src=x onerror=alert(1)>",
    "<script>alert(1)</script>",
    "- <img src=x onerror=alert(1)>",
    "<pre><img src=x onerror=alert(1)//",
  ]) {
    const html = noteHtml(md);
    assert.doesNotMatch(html, /<(?:img|script|pre)/i, md);
    assert.match(html, /&lt;(?:img|script)/, md);
  }
});

test("note-html: the crawler's <path> marker stays readable", () => {
  assert.equal(noteHtml("Reads files under <path>"), "<p>Reads files under &lt;path&gt;</p>\n");
});

test("note-html: a script address is not a link; web links and markdown still render", () => {
  for (const md of ["[open](javascript:alert(1))", "[open](javascript&colon;alert(1))", "<javascript:alert(1)>"]) {
    assert.doesNotMatch(noteHtml(md), /<a /, md);
  }
  assert.equal(noteHtml("[a](https://a.dev) and `x < y`"), '<p><a href="https://a.dev">a</a> and <code>x &lt; y</code></p>\n');
  assert.match(noteHtml("## Notes\nSee <https://a.dev>"), /<h2>Notes<\/h2>\n<p>See <a href="https:\/\/a\.dev">/);
});

test("note-html: the detail page renders a note through noteHtml", () => {
  const page = readFileSync(new URL("../src/app/e/[type]/[slug]/page.tsx", import.meta.url), "utf8");
  assert.match(page, /noteHtml\(plainNoteBody\(body\)\)/);
  assert.doesNotMatch(page, /marked\.parse/);
});
