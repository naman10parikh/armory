// Five rules that must hold for any input, each tried on a thousand or more generated ones. The generator is seeded, so a
// failure repeats, and it prints the input that broke the rule. The inputs that did break one are the examples below.
// next/server and the catalog search are stubbed and fetch is replaced, so nothing is installed, read or sent.
// Node strips the TypeScript: run with Node 22.6 or newer and --experimental-strip-types, or plain node from 23.6.
import { after, test } from "node:test";
import assert from "node:assert/strict";
import { createHmac } from "node:crypto";
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { register } from "node:module";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { componentOf, parseFrontmatter } from "../../ingest/catalog.mjs";
import { toMarkdown } from "../../ingest/crawl.mjs";
import { deriveInstall } from "../../ingest/surface.mjs";
import { gradeComponent } from "../../ingest/test-gate.mjs";
import { computeRows } from "../../lib/rank.mjs";
import { rawSignals } from "../src/lib/raw-signals.ts";

const js = (code) => `data:text/javascript,${encodeURIComponent(code)}`;
const stubs = { "server-only": js(""), "next/server": js("export class NextResponse extends Response {}"), "@/lib/ask-core": js("export const askCatalog = async () => ({ items: [] });") };
register("./resolve-ts.mjs", import.meta.url);
register(js(`const stubs = ${JSON.stringify(stubs)};
export const resolve = (s, c, next) => (stubs[s] ? { url: stubs[s], shortCircuit: true } : next(s, c));`));
const { POST } = await import("../src/app/api/inbound/email/route.ts");
const { GET } = await import("../src/app/api/rank.csv/route.ts");
const { alternativesFor } = await import("../src/lib/alternatives.ts");
const { renderAnswer } = await import("../src/lib/answer.ts");
let seed = 20261228;
const random = () => {
  seed = (seed + 0x6d2b79f5) | 0;
  let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
  t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
  return ((t ^ (t >>> 14)) >>> 0) / 2 ** 32;
};
const pick = (from) => from[Math.floor(random() * from.length)];
const some = (max, make) => Array.from({ length: Math.floor(random() * (max + 1)) }, make);
const WORDS = ["", "a", "Drives a browser", "[Beta]", "2048", "-1.5", "1e21", "NaN", "null", "true", "=1+1", "+", "- b", "@acme/tool", "ключ", "日本", "😀", '"q"', "'", ",", "a, b", "# b", ">", "|", "---", "x".repeat(3000)];
const text = () => some(4, () => pick(WORDS)).join(pick(["", " ", ", "]));

test("the gate lets no note in whose text is not text or whose tags are no list, and refuses none that a crawler wrote", () => {
  for (let i = 0; i < 2500; i += 1) {
    const field = { name: pick(["tool", "12306", "true"]), type: "mcps", description: text(), source_repo: text(), source_url: text(), license: text(), verified_at: text() };
    const note = `---\n${Object.entries(field).map(([k, v]) => `${k}: ${v}`).join("\n")}\ntags: ${pick(["[a, b]", "[]", text()])}\n---\n`;
    const row = componentOf(parseFrontmatter(note), "mcps", "tool.md");
    const readable = Object.keys(field).every((k) => typeof row[k] === "string") && Array.isArray(row.tags);
    assert.equal(gradeComponent(note).l1.length === 0, readable, note);
    const crawled = toMarkdown({ frontmatter: { ...field, tags: some(3, text) }, body: text() });
    assert.deepEqual(gradeComponent(crawled).l1, [], crawled);
  }
});

test("more evidence never lowers a score, a copy of a listing or a failed test changes none, and no evidence is no score", () => {
  const AT = ["https://github.com/acme/", "https://github.com/acme/kit/tree/main/", "https://mcp.so/server/", "https://h.example/"];
  // Up to 500,000: lib/rank.mjs reads more stars than that as a mislabelled usage figure (STAR_CEILING) and drops them.
  const count = () => pick([null, null, null, -1, 0, 1, 2, 12, 99, 4500.5, 45_000, 499_000]);
  for (let i = 0; i < 1000; i += 1) {
    const only = pick([null, ...AT]); // one kind of page, or a mix: a kind is ranked by itself from 30 measured pages on
    const list = Array.from({ length: pick([1, 2, 3, 5, 8, 48]) }, (_, n) => ({ name: `tool-${n}`, type: "mcps", source_url: `${only ?? pick(AT)}tool-${n}`, stars: count(), forks: count(), mentions: count(), eval_score: pick([null, null, 0, 1]) }));
    const at = Math.floor(random() * list.length), signal = pick(["stars", "forks", "mentions"]);
    const more = { ...list[at], [signal]: Math.max(list[at][signal], 0) + pick([1, 7, 1000]) };
    const input = `${signal} of row ${at} raised to ${more[signal]} in ${JSON.stringify(list)}`;
    const rows = computeRows(list), before = rows.map((r) => r.scores.exact);
    const measured = list.map((c) => c.eval_score > 0 || c.mentions > 0 || (c.stars > 0 && !c.source_url.includes("/tree/")) || (c.forks > 0 && c.source_url.startsWith(`${AT[0]}tool`)));
    assert.ok(before.every((s, n) => (measured[n] ? s > 0 && s <= 100 : s === null)), input);
    assert.ok(computeRows(list.with(at, more))[at].scores.exact >= before[at], input);
    assert.deepEqual(computeRows([...list, { ...list[at], name: "copy" }]).map((r) => r.scores.exact), [...before, before[at]], input);
    assert.deepEqual(computeRows(list.map((c) => ({ ...c, eval_score: c.eval_score || null }))).map((r) => r.scores), rows.map((r) => r.scores), input);
    assert.deepEqual(list.map((c) => rawSignals(c).stars), rows.map((r) => r.signals.stars), input); // the site's cards
  }
});

const dir = mkdtempSync(join(tmpdir(), "armory-rules-"));
after(() => rmSync(dir, { recursive: true, force: true }));
const LINK = '=HYPERLINK("https://h.example","Open")';
const listed = Array.from({ length: 2000 }, (_, n) => ({ name: `tool-${n}`, type: "mcps", description: n ? text() : LINK, source_url: pick(["https://github.com/acme/tool", 'https://h.example/a,"b"']), stars: pick([null, 1, 900]) }));
writeFileSync(join(dir, "catalog.json"), JSON.stringify({ components: listed }));
process.chdir(dir); // the export reads the catalog from the working directory
const cells = (line) => [...line.matchAll(/(?:^|,)(?:"((?:[^"]|"")*)"|([^",]*))/g)].map((m) => m[1]?.replaceAll('""', '"') ?? m[2]);
const csv = (await GET(new Request("https://armory.test/api/rank.csv")).text()).split("\n").slice(1).map(cells);
test("the CSV holds each row once, as it is listed, and no cell a spreadsheet would run as a formula", () => {
  assert.equal(new Set(csv.map((row) => row[1])).size, listed.length);
  for (const row of csv) {
    const { description, source_url } = listed[row[1].slice("tool-".length)];
    const words = description.slice(0, 160);
    assert.deepEqual([row.length, row[8], row[9]], [10, source_url, /^[=+\-@]/.test(words) ? `'${words}` : words], description);
  }
});

Object.assign(process.env, { AGENTMAIL_WEBHOOK_SECRET: `whsec_${Buffer.from("test").toString("base64")}`, AGENTMAIL_API_KEY: "test" });
// Posts one message as AgentMail does, with `forge` changing the signed request. Returns who an answer was mailed to.
async function answered(from, forge = {}) {
  const mailed = [];
  globalThis.fetch = async (_url, { body }) => { mailed.push(JSON.parse(body).to); return Response.json({}); };
  const raw = JSON.stringify({ event_id: "e", message: { inbox_id: "armory@agentmail.to", from, subject: "browser mcp" } });
  const ts = String(Math.floor(Date.now() / 1000) + (forge.late ?? 0));
  const signature = createHmac("sha256", forge.secret ?? "test").update(`e.${ts}.${raw}`).digest("base64").slice(0, forge.cut);
  const headers = { "svix-id": forge.id ?? "e", "svix-timestamp": forge.ts ?? ts, "svix-signature": `v1,${signature}` };
  await POST(new Request("https://armory.test/api/inbound/email", { method: "POST", headers, body: raw + (forge.tail ?? "") }));
  return mailed;
}
test("an answer is mailed only for a signed, fresh request, and only to the one address that wrote", async () => {
  const OTHER = ["<joe@example.net>", '"<joe@example.net>"', "joe@example.net", "(joe@example.net)", '"Doe, Jane"'];
  for (let i = 0; i < 1000; i += 1) {
    const writer = pick(["jane@example.org", "o'neil+x@mail.example.co.uk", "ключ@пример.рф"]);
    const name = some(3, () => pick([...WORDS, ...OTHER])).join(" ");
    const from = pick([writer, `<${writer}>`, `${name} <${writer}>`, `${name}<${writer}>`, `${writer} (${pick(["Jane", OTHER[0]])})`]);
    assert.deepEqual(await answered(from), [writer], from);
    const unclear = pick([`${writer}, joe@example.net`, `<${writer}> (a (b) <joe@example.net>)`, "Jane", "<>", "", null, 7, [writer], { address: writer }]);
    assert.deepEqual(await answered(unclear), [], JSON.stringify(unclear));
    const forge = pick([{ secret: pick(["", "Test"]) }, { late: pick([-1e9, -302, 302]) }, { ts: pick(["", "NaN", "0", "1e99"]) }, { cut: pick([0, 1, 43]) }, { id: "f" }, { tail: " " }]);
    assert.deepEqual(await answered(writer, forge), [], JSON.stringify(forge));
  }
});

// A row for known malware stays in the catalog as a warning, and its description opens with these words.
test("a row that says DO NOT INSTALL is never offered: a reply that names it says so, and nothing gives a link or a command for it", () => {
  const JOBS = ["browser", "invoices", "calendar", "screenshots", "translation"];
  for (let i = 0; i < 2000; i += 1) {
    const rows = Array.from({ length: pick([1, 2, 5, 8]) }, (_, n) => {
      const warned = random() < 0.4, says = some(5, () => pick([...WORDS, ...JOBS])).join(" ");
      const desc = warned ? `${pick(["DO NOT INSTALL. ", "Do not install: ", " do not install, "])}${says}` : says;
      return { warned, desc, name: `tool-${n}`, title: pick([undefined, `Tool ${n}`]), type: "mcps", component: "mcp", tags: some(3, () => pick(JOBS)), url: pick([null, `https://github.com/acme/tool-${n}`]), universal: pick([null, 12.3, 99.9]), installable: random() < 0.5 };
    });
    const input = JSON.stringify(rows);
    for (const channel of ["email", "sms"]) {
      const said = renderAnswer(rows, "browser", { channel }).split(/\n+(?=\d\. )/);
      for (const [n, r] of rows.entries()) {
        const pickText = said.find((p) => p.startsWith(`${n + 1}. ${r.title || r.name}`));
        if (!pickText) continue; // a reply holds the first few rows only
        if (r.warned) assert.ok(/do not install/i.test(pickText) && !/github\.com|armory install|set it up/i.test(pickText), `${channel}: ${pickText}\n${input}`);
        else assert.ok(pickText.includes(r.url ?? ""), `${channel}: ${pickText}\n${input}`);
      }
    }
    for (const r of rows) assert.equal(/git clone/.test(deriveInstall({ ...r, description: r.desc, source_url: "", source_repo: "acme/tool" })), !r.warned, input);
    assert.deepEqual(alternativesFor(rows[0], `shelf-${i}`, rows).filter((r) => r.warned), [], input);
  }
});

test("the inputs that broke a rule", async () => {
  const wrong = (line) => gradeComponent(`---\nname: tool\ntype: mcps\n${line}\n---\n`).l1;
  assert.deepEqual(wrong("description: [Beta] Drives a real browser"), ["description is not text: put it in quotes"]);
  assert.deepEqual(wrong('description: "[Beta] Drives a real browser"'), []);
  assert.deepEqual(wrong("description: Drives a real browser\ntags: browser"), ["tags is not a list: write [one, two]"]);
  assert.equal(csv.find((row) => row[1] === "tool-0")[9], `'${LINK}`);
  assert.deepEqual(await answered('"<joe@example.net>" <jane@example.org>'), ["jane@example.org"]);
  // A forged signature of the right length with a letter that takes two bytes: the comparison threw, so the answer was a 500.
  const headers = { "svix-id": "e", "svix-timestamp": String(Math.floor(Date.now() / 1000)), "svix-signature": `v1,é${"A".repeat(43)}` };
  assert.equal((await POST(new Request("https://armory.test/api/inbound/email", { method: "POST", headers, body: "{}" }))).status, 401);
});
