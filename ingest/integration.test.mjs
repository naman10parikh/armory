// Armory integration + chaos tests (B2 + B5) — the crawl→promote→catalog round-trip
// and malformed-input resilience, over throwaway tmp fixtures so the REAL brain is
// never touched. Zero-dep (node:test). Runs in CI via `node --test ingest/` and as a
// pre-promote gate. Complements test-pyramid.test.mjs (L1 unit + contract) and
// test-gate.mjs (full-catalog behavioral gate). Nothing ships unless these pass.
import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, mkdirSync, writeFileSync, existsSync, readFileSync, readdirSync, rmSync, copyFileSync, realpathSync } from "node:fs";
import { execFileSync } from "node:child_process";
import { join } from "node:path";
import { tmpdir } from "node:os";
import { promote, normName } from "./promote.mjs";
import { promoteAll, enrichRelated } from "./promote.mjs";
import { parseFrontmatter } from "./catalog.mjs";
import { gradeComponent } from "./test-gate.mjs";
import { deriveInstall } from "./surface.mjs";

// A fully-valid stub (filename must equal `name`; carries every REQUIRED field).
function validStub(name = "acme-mcp") {
  return `---
name: ${name}
type: mcps
description: >
  ${name} exposes ACME's widget API to agents — list, create, and reconcile widgets
  with idempotency keys and cursor pagination.
source_url: https://github.com/acme/${name}
license: MIT
verified_at: 2026-06-01
tags: [test, mcp]
---
## What it is
A real-shaped component used only by the integration test.
`;
}

function freshSandbox() {
  const root = mkdtempSync(join(tmpdir(), "armory-it-"));
  const incoming = join(root, "incoming", "testsrc");
  const components = join(root, "components");
  mkdirSync(incoming, { recursive: true });
  mkdirSync(components, { recursive: true });
  return { root, incoming, components };
}
const silent = () => {};

// ── B2 integration: crawl→promote round-trip lands a catalog-ingestible file ──
test("integration: a valid crawled stub promotes into <type>/ and is catalog-ingestible", () => {
  const { root, incoming, components } = freshSandbox();
  try {
    writeFileSync(join(incoming, "acme-mcp.md"), validStub("acme-mcp"));
    const res = promote(incoming, components, { dryRun: false, log: silent });
    assert.equal(res.promoted.length, 1, "one component promoted");
    assert.equal(res.invalid.length, 0, "nothing invalid");
    const dest = join(components, "mcps", "acme-mcp.md");
    assert.ok(existsSync(dest), "landed under components/mcps/");
    // round-trip: the promoted file parses AND passes the same gate buildCatalog relies on.
    const written = readFileSync(dest, "utf8");
    assert.equal(parseFrontmatter(written).name, "acme-mcp", "frontmatter survives the move");
    const { l1, l2 } = gradeComponent(written);
    assert.deepEqual(l1, [], "promoted output has no functional gate failures");
    assert.deepEqual(l2, [], "promoted output has no behavioral gate failures");
  } finally { rmSync(root, { recursive: true, force: true }); }
});

// ── B2 integration: dedup — the same (name,type) is not promoted twice ────────
test("integration: promote dedupes a component already present in the target", () => {
  const { root, incoming, components } = freshSandbox();
  try {
    // First pass: promote acme-mcp.
    writeFileSync(join(incoming, "acme-mcp.md"), validStub("acme-mcp"));
    promote(incoming, components, { dryRun: false, log: silent });
    // Second source carries the same component → must be skipped as a dup, not re-written.
    const incoming2 = join(root, "incoming", "othersrc");
    mkdirSync(incoming2, { recursive: true });
    writeFileSync(join(incoming2, "acme-mcp.md"), validStub("acme-mcp"));
    const res2 = promote(incoming2, components, { dryRun: false, log: silent });
    assert.equal(res2.promoted.length, 0, "duplicate not promoted");
    assert.equal(res2.skipped.length, 1, "duplicate counted as skipped");
  } finally { rmSync(root, { recursive: true, force: true }); }
});

// ── B2 integration: validation gate — a malformed stub is rejected, not landed ─
test("integration: an invalid stub (missing required field) is rejected, nothing written", () => {
  const { root, incoming, components } = freshSandbox();
  try {
    const bad = validStub("broken-mcp").replace(/source_url:.*\n/, ""); // drop a REQUIRED field
    writeFileSync(join(incoming, "broken-mcp.md"), bad);
    const res = promote(incoming, components, { dryRun: false, log: silent });
    assert.equal(res.promoted.length, 0, "invalid stub not promoted");
    assert.equal(res.invalid.length, 1, "flagged invalid");
    assert.ok(!existsSync(join(components, "mcps", "broken-mcp.md")), "no file leaked into target");
  } finally { rmSync(root, { recursive: true, force: true }); }
});

// ── B2 integration: default is dry-run — promote NEVER writes without {dryRun:false} ──
test("integration: promote is dry-run by default (no accidental writes)", () => {
  const { root, incoming, components } = freshSandbox();
  try {
    writeFileSync(join(incoming, "acme-mcp.md"), validStub("acme-mcp"));
    const res = promote(incoming, components, { log: silent }); // dryRun defaults true
    assert.equal(res.promoted.length, 1, "reports what it WOULD promote");
    assert.ok(!existsSync(join(components, "mcps", "acme-mcp.md")), "but writes nothing in dry-run");
    assert.ok(existsSync(join(incoming, "acme-mcp.md")), "and leaves the source stub in place");
  } finally { rmSync(root, { recursive: true, force: true }); }
});

test("unit: awesome-claude-code keeps a CSV row with a line break inside a quoted field", async () => {
  const { awesomeCcAdapter } = await import("./crawl-awesome-cc.mjs");
  const root = mkdtempSync(join(tmpdir(), "armory-it-"));
  try {
    writeFileSync(join(root, "THE_RESOURCES_TABLE.csv"), [
      "Display Name,Category,Primary Link,License,Description,Active,Removed From Origin",
      'Widget,Hooks,https://github.com/acme/widget,MIT,"First line, with ""quotes""',
      'second line",TRUE,FALSE',
      "Gadget,Hooks,https://github.com/acme/gadget,MIT,Plain text,TRUE,FALSE",
    ].join("\n"));
    const adapter = awesomeCcAdapter({ repoDir: root });
    const rows = await adapter.fetch();
    assert.deepEqual(rows.map((r) => r["Display Name"]), ["Widget", "Gadget"]);
    assert.equal(adapter.toComponent(rows[0]).frontmatter.description, 'First line, with "quotes" second line');
  } finally { rmSync(root, { recursive: true, force: true }); }
});

// ── crawl-anthropic: a clone that yields nothing never wipes the earlier stubs ─
test("integration: crawl-anthropic keeps earlier stubs and fails when a clone is empty", async () => {
  const { copyFileSync, realpathSync } = await import("node:fs");
  const { spawnSync } = await import("node:child_process");
  const root = realpathSync(mkdtempSync(join(tmpdir(), "armory-it-")));
  try {
    const put = (path, text) => { mkdirSync(join(root, path, ".."), { recursive: true }); writeFileSync(join(root, path), text); };
    mkdirSync(join(root, "ingest"));
    for (const f of ["crawl-anthropic.mjs", "crawl.mjs", "catalog.mjs"]) {
      copyFileSync(new URL(`./${f}`, import.meta.url), join(root, "ingest", f));
    }
    mkdirSync(join(root, "clones", "anthropic-skills"), { recursive: true }); // cloned, but no skills/ inside
    put("clones/mcp-servers/src/fetch/README.md", "# Fetch\n\nA server that fetches web pages for an agent.\n");
    put("clones/anthropic-cookbook/registry.yaml", "- title: Router\n  description: Route a request to the right prompt.\n  path: patterns/router.ipynb\n");
    put("clones/anthropic-quickstarts/agents/README.md", "# Agents\n\nA small starter project for building agents.\n");
    put("incoming/anthropic-official/skills/docx.md", "earlier stub");
    const run = spawnSync(process.execPath, [join(root, "ingest", "crawl-anthropic.mjs")],
      { encoding: "utf8", env: { ...process.env, ANTHROPIC_CLONES: join(root, "clones") } });
    assert.ok(existsSync(join(root, "incoming/anthropic-official/skills/docx.md")), "the earlier stub is still there");
    assert.equal(run.status, 2, run.stderr);
    assert.match(run.stderr, /anthropics\/skills/);
  } finally { rmSync(root, { recursive: true, force: true }); }
});

// ── the gate grades mock-* and index* components; only README.md, MOC.md and index.md are navigation ──
test("integration: test-gate grades a component whose name starts with moc or index", async () => {
  const { spawnSync } = await import("node:child_process");
  const { fileURLToPath } = await import("node:url");
  const { relative } = await import("node:path");
  const { root, incoming } = freshSandbox();
  try {
    const husk = (name) => `---\nname: ${name}\ntype: mcps\ndescription: x\n---\n`;
    for (const name of ["mock-server-mcp", "indexer-mcp"]) writeFileSync(join(incoming, `${name}.md`), husk(name));
    for (const name of ["README", "MOC", "index"]) writeFileSync(join(incoming, `${name}.md`), "# Navigation\n");
    const repo = fileURLToPath(new URL("..", import.meta.url));
    const gate = fileURLToPath(new URL("./test-gate.mjs", import.meta.url));
    const run = spawnSync(process.execPath, [gate, relative(repo, incoming)], { encoding: "utf8" });
    assert.match(run.stdout, /^test-gate: 2 components/, "both components are graded, the navigation pages are not");
    assert.equal(run.status, 2, "two husks are over the drift tolerance");
  } finally { rmSync(root, { recursive: true, force: true }); }
});

// ── the bulk path never replaces a note with another repository's product (CP147 D-03) ──
test("integration: promoteAll never replaces or overwrites the note of a different repository", () => {
  const root = mkdtempSync(join(tmpdir(), "armory-it-"));
  try {
    const components = join(root, "components");
    const incoming = join(root, "incoming");
    mkdirSync(join(components, "mcps"), { recursive: true });
    mkdirSync(join(incoming, "anthropic-official"), { recursive: true });
    const imported = "Discovered via the PulseMCP registry.\n";
    const notes = {
      "apple-mcp": stubFor("apple-mcp", "https://github.com/aaronroef/apple-mcp") + imported,
      "acme-mcp": validStub("acme-mcp") + imported,
      acme: validStub("acme") + imported,
    };
    for (const [name, text] of Object.entries(notes)) writeFileSync(join(components, "mcps", `${name}.md`), text);
    // The same name from another owner, and a stub for acme/acme-mcp under the name acme/acme already has.
    writeFileSync(join(incoming, "anthropic-official", "apple-mcp.md"), stubFor("apple-mcp", "https://github.com/someone-else/apple-mcp"));
    writeFileSync(join(incoming, "anthropic-official", "acme.md"), stubFor("acme", "https://github.com/acme/acme-mcp"));
    promoteAll(incoming, components, ["anthropic-official", "anthropic-skills", "pulsemcp-full"], { dryRun: false, log: silent });
    for (const [name, text] of Object.entries(notes)) {
      const path = join(components, "mcps", `${name}.md`);
      assert.ok(existsSync(path), `${name}.md is still there`);
      assert.equal(readFileSync(path, "utf8"), text, `${name}.md is untouched`);
    }
  } finally { rmSync(root, { recursive: true, force: true }); }
});

// ── B5 chaos/monkey: garbage stubs must be rejected without crashing ──────────
test("chaos: promote survives garbage/binary/huge stubs without throwing", () => {
  const { root, incoming, components } = freshSandbox();
  try {
    writeFileSync(join(incoming, "empty.md"), "");
    writeFileSync(join(incoming, "nofm.md"), "just text, no frontmatter at all");
    writeFileSync(join(incoming, "brokenfm.md"), "---\nname: x\n  : : :\n---\n");
    writeFileSync(join(incoming, "huge.md"), "---\nname: huge\ntype: mcps\n---\n" + "A".repeat(2_000_000));
    writeFileSync(join(incoming, "binary.md"), Buffer.from([0, 1, 2, 255, 254, 0, 0, 10]));
    let res;
    assert.doesNotThrow(() => { res = promote(incoming, components, { dryRun: false, log: silent }); });
    assert.equal(res.promoted.length, 0, "no garbage stub is ever promoted");
    assert.ok(res.invalid.length >= 1, "garbage is classified as invalid");
  } finally { rmSync(root, { recursive: true, force: true }); }
});

// ── a component named after its category never lands on the category's hub note ──
test("integration: promote and promoteAll never overwrite a category hub note", () => {
  const { root, incoming, components } = freshSandbox();
  try {
    mkdirSync(join(components, "skills"), { recursive: true });
    const hub = join(components, "skills", "skills.md");
    const text = "---\ntype: moc\ntitle: Skills hub\n---\n# skills\n";
    writeFileSync(hub, text);
    writeFileSync(join(incoming, "skills.md"), validStub("skills").replace("type: mcps", "type: skills"));
    const { stats } = promoteAll(join(root, "incoming"), components, ["testsrc"], { dryRun: false, log: silent });
    assert.equal(readFileSync(hub, "utf8"), text, "promoteAll leaves the hub note alone");
    assert.equal(stats.invalid, 1);
    const res = promote(incoming, components, { dryRun: false, log: silent });
    assert.equal(readFileSync(hub, "utf8"), text, "promote leaves the hub note alone");
    assert.equal(res.invalid.length, 1, "the stub is reported, not dropped in silence");
  } finally { rmSync(root, { recursive: true, force: true }); }
});

// ── the gate never passes a folder it did not read ──
test("integration: test-gate reads an absolute folder and fails on a missing one", async () => {
  const { spawnSync } = await import("node:child_process");
  const { fileURLToPath } = await import("node:url");
  const { root, incoming } = freshSandbox();
  try {
    writeFileSync(join(incoming, "husk-mcp.md"), "---\nname: husk-mcp\ntype: mcps\ndescription: x\n---\n");
    const gate = fileURLToPath(new URL("./test-gate.mjs", import.meta.url));
    const run = (dir) => spawnSync(process.execPath, [gate, dir], { encoding: "utf8" });
    const absolute = run(incoming);
    assert.match(absolute.stdout, /^test-gate: 1 components/);
    assert.equal(absolute.status, 2, "the husk is over the drift tolerance");
    const page = run(join(incoming, "husk-mcp.md"));
    assert.match(page.stdout, /^test-gate: 1 components/);
    assert.equal(page.status, 2, "one page alone is graded too");
    const missing = run(join(root, "no-such-folder"));
    assert.equal(missing.status, 1, "a missing folder is not a pass");
    assert.match(missing.stderr, /does not exist/);
  } finally { rmSync(root, { recursive: true, force: true }); }
});

// ── crawl-aimemory: a tool listed in two README tables is one stub ────────────
test("integration: crawl-aimemory writes one stub for a tool in two tables", async () => {
  const { copyFileSync, readdirSync, realpathSync } = await import("node:fs");
  const { spawnSync } = await import("node:child_process");
  const { pathToFileURL } = await import("node:url");
  const root = realpathSync(mkdtempSync(join(tmpdir(), "armory-it-")));
  try {
    mkdirSync(join(root, "ingest"));
    for (const f of ["crawl-aimemory.mjs", "crawl.mjs", "catalog.mjs"]) {
      copyFileSync(new URL(`./${f}`, import.meta.url), join(root, "ingest", f));
    }
    const readme = [
      "| Name | URL | Open / Close | GitHub URL | Category | Storage |",
      "|---|---|---|---|---|---|",
      "| cognee | https://www.cognee.ai/ | Open source | https://github.com/topoteretes/cognee | Memory tool | Graph |",
      "",
      "| Name | Description | URL | Open / Close | GitHub URL | Category | Storage |",
      "|---|---|---|---|---|---|---|",
      "| cognee | Builds a self-hosted knowledge graph | https://www.cognee.ai/ | Open source | https://github.com/topoteretes/cognee | Memory tool | Graph |",
    ].join("\n");
    const mock = join(root, "mock-fetch.mjs");
    writeFileSync(mock, `globalThis.fetch = async () => ({ ok: true, text: async () => ${JSON.stringify(readme)} });\n`);
    const run = spawnSync(process.execPath,
      ["--import", pathToFileURL(mock).href, join(root, "ingest", "crawl-aimemory.mjs"), "--apply"], { encoding: "utf8" });
    assert.equal(run.status, 0, run.stderr);
    const out = join(root, "incoming", "aimemory");
    assert.deepEqual(readdirSync(out), ["cognee.md"]);
    assert.match(readFileSync(join(out, "cognee.md"), "utf8"), /self-hosted knowledge graph/, "the row with a description wins");
  } finally { rmSync(root, { recursive: true, force: true }); }
});

// ── migrate-awesome: a list it cannot read never wipes the earlier stubs ──────
test("integration: migrate-awesome keeps earlier stubs and fails when nothing parses", async () => {
  const { spawnSync } = await import("node:child_process");
  const root = realpathSync(mkdtempSync(join(tmpdir(), "armory-it-")));
  try {
    mkdirSync(join(root, "ingest"));
    for (const f of ["migrate-awesome.mjs", "crawl.mjs", "catalog.mjs"]) {
      copyFileSync(new URL(`./${f}`, import.meta.url), join(root, "ingest", f));
    }
    const clone = join(root, "clone");
    mkdirSync(clone);
    writeFileSync(join(clone, "README.md"), "# The list has moved\n");
    // Upstream's newer header: the link column is Link, not Primary Link.
    writeFileSync(join(clone, "THE_RESOURCES_TABLE.csv"),
      "ID,Display Name,Category,Link,Active\nx-1,Widget,Status Lines,https://github.com/acme/widget,TRUE\n");
    for (const [flag, dir] of [["--amcp", "awesome-mcp-servers"], ["--acc", "awesome-claude-code-full"]]) {
      const kept = join(root, "incoming", dir, "kept.md");
      mkdirSync(join(root, "incoming", dir), { recursive: true });
      writeFileSync(kept, "earlier stub");
      const run = spawnSync(process.execPath, [join(root, "ingest", "migrate-awesome.mjs"), flag, clone], { encoding: "utf8" });
      assert.ok(existsSync(kept), `${flag}: the earlier stub is still there`);
      assert.equal(run.status, 1, `${flag}: the run fails`);
      assert.match(run.stderr, /the earlier stubs are kept/);
    }
  } finally { rmSync(root, { recursive: true, force: true }); }
});

// ── the entries one file lists are not copies of each other (D-08) ────────────
test("integration: dedupBySourceUrl keeps every entry of one file and still folds a repository listed twice", async () => {
  const { dedupBySourceUrl } = await import("./promote.mjs");
  const { root, components } = freshSandbox();
  try {
    mkdirSync(join(components, "hooks"), { recursive: true });
    const put = (name, url) => writeFileSync(join(components, "hooks", `${name}.md`), stubFor(name, url).replace("type: mcps", "type: hooks"));
    put("guard-files", "https://github.com/acme/kit/blob/main/hooks/README.md");
    put("guard-shell", "https://github.com/acme/kit/blob/main/hooks/README.md");
    put("kit", "https://github.com/acme/kit");
    put("kit-2", "https://github.com/acme/kit");
    const { removed } = dedupBySourceUrl(components, { apply: true, log: silent });
    assert.deepEqual(readdirSync(join(components, "hooks")).sort(), ["guard-files.md", "guard-shell.md", "kit.md"]);
    assert.equal(removed, 1, "only the second listing of the repository goes");
  } finally { rmSync(root, { recursive: true, force: true }); }
});

// ── a component in a folder the catalog never reads fails validation ──
test("integration: validate fails a component in a folder that is not a category", async () => {
  const { spawnSync } = await import("node:child_process");
  const root = mkdtempSync(join(tmpdir(), "armory-it-"));
  try {
    mkdirSync(join(root, "ingest"));
    for (const f of ["validate.mjs", "catalog.mjs"]) copyFileSync(new URL(`./${f}`, import.meta.url), join(root, "ingest", f));
    const put = (folder, name, text) => {
      mkdirSync(join(root, "brain", "components", folder), { recursive: true });
      writeFileSync(join(root, "brain", "components", folder, `${name}.md`), text);
    };
    const run = () => spawnSync(process.execPath, [join(root, "ingest", "validate.mjs")], { encoding: "utf8" });
    put("mcps", "acme-mcp", validStub("acme-mcp"));
    assert.equal(run().status, 0, "a component in its category passes");
    put("cli-tools", "acme-cli", validStub("acme-cli").replace("type: mcps", "type: clis-tools"));
    const bad = run();
    assert.equal(bad.status, 1, "the mistyped folder fails");
    assert.match(bad.stderr, /components\/cli-tools\/acme-cli\.md: folder "cli-tools" is not one of/);
  } finally { rmSync(root, { recursive: true, force: true }); }
});

// ── runCrawl writes one file per item, even when two titles share a slug ───────
test("integration: runCrawl keeps both items when two titles share a slug", async () => {
  const { githubAwesomeList, runCrawl } = await import("./crawl.mjs");
  const root = mkdtempSync(join(tmpdir(), "armory-it-"));
  try {
    const markdown = "- [Server](https://github.com/a/server) — First\n- [server](https://github.com/b/server) — Second\n";
    const written = await runCrawl(githubAwesomeList({ name: "list", markdown }), { dryRun: false, outDir: root, log: silent });
    assert.equal(written.length, 2);
    const read = (name) => parseFrontmatter(readFileSync(join(root, "list", `${name}.md`), "utf8"));
    assert.equal(read("server").source_url, "https://github.com/a/server", "the first item is not overwritten");
    assert.equal(read("server-2").source_url, "https://github.com/b/server");
    assert.equal(read("server-2").name, "server-2", "the name equals the filename, as promote requires");
  } finally { rmSync(root, { recursive: true, force: true }); }
});

// ── vendor.mjs copies a skill's other files unchanged. It runs as a copy inside a throwaway folder ──
test("integration: vendor copies a skill's PDF, requirements and scripts byte for byte", async () => {
  const { spawnSync } = await import("node:child_process");
  const root = mkdtempSync(join(tmpdir(), "armory-it-"));
  try {
    const clones = join(root, "clones", "armory-vendor");
    for (const d of ["anthropic-skills", "obra-superpowers", "wshobson-agents", "wshobson-commands", "voltagent", "dl-ezo", "davila7", "patrickjs", "disler"]) {
      mkdirSync(join(clones, `armory-${d}`), { recursive: true });
    }
    mkdirSync(join(root, "ingest"));
    const script = join(root, "ingest", "vendor.mjs");
    const src = readFileSync(new URL("./vendor.mjs", import.meta.url), "utf8");
    writeFileSync(script, src.replaceAll('"/tmp/', `"${join(root, "clones")}/`));
    const skill = join(clones, "armory-anthropic-skills", "skills", "demo");
    mkdirSync(skill, { recursive: true });
    const files = {
      "show.pdf": Buffer.from([0x25, 0x50, 0x44, 0x46, 0x2d, 0xff, 0xfe, 0x00, 0x80, 0x0a]),
      "requirements.txt": Buffer.from("pillow>=10.0.0\n"),
      "run.js": Buffer.from("#!/usr/bin/env node\nconsole.log(1);\n"),
    };
    for (const [name, bytes] of Object.entries(files)) writeFileSync(join(skill, name), bytes);
    writeFileSync(join(skill, "SKILL.md"), "---\nname: demo\n---\n# Demo\n");
    const run = spawnSync(process.execPath, [script, "--apply"], { encoding: "utf8" });
    assert.equal(run.status, 0, run.stderr);
    for (const [name, bytes] of Object.entries(files)) {
      assert.ok(readFileSync(join(root, "skills", "demo", name)).equals(bytes), `${name} is unchanged`);
    }
    assert.match(readFileSync(join(root, "skills", "demo", "SKILL.md"), "utf8"), /vendored by Armory/);
  } finally { rmSync(root, { recursive: true, force: true }); }
});

// ── a clone that stopped half way is not a cached clone on the next run ───────
test("integration: vendor never takes a half-finished clone as a cached one", async () => {
  const { spawnSync } = await import("node:child_process");
  const root = mkdtempSync(join(tmpdir(), "armory-it-"));
  try {
    mkdirSync(join(root, "ingest"));
    const script = join(root, "ingest", "vendor.mjs");
    const src = readFileSync(new URL("./vendor.mjs", import.meta.url), "utf8");
    writeFileSync(script, src.replaceAll('"/tmp/', `"${join(root, "clones")}/`));
    const kept = join(root, "skills", "demo", "SKILL.md");
    mkdirSync(join(root, "skills", "demo"), { recursive: true });
    writeFileSync(kept, "---\nname: demo\n---\n# Demo\n");
    // A git that makes the folder, its last argument, and then fails, as a checkout on a full disk does.
    mkdirSync(join(root, "bin"));
    writeFileSync(join(root, "bin", "git"), "#!/bin/sh\nfor d; do :; done\nmkdir -p \"$d\"\nexit 128\n", { mode: 0o755 });
    const env = { ...process.env, PATH: `${join(root, "bin")}:${process.env.PATH}` };
    for (const n of [1, 2]) {
      const run = spawnSync(process.execPath, [script, "--apply"], { encoding: "utf8", env });
      assert.equal(run.status, 1, `run ${n} reports the failed clone`);
      assert.ok(existsSync(kept), `run ${n} deletes nothing`);
    }
  } finally { rmSync(root, { recursive: true, force: true }); }
});

// ── unit: normName is the dedup key (collapses -mcp/-server suffixes) ──────────
test("unit: normName collapses suffix/spelling variants to one dedup key", () => {
  assert.equal(normName("Stripe-MCP"), normName("stripe"));
  assert.equal(normName("github-mcp-server"), normName("github"));
  assert.notEqual(normName("microsoft-playwright-mcp"), normName("executeautomation-playwright-mcp-server"));
});

test("unit: cc-templates install commands do not depend on where the source was cloned", async () => {
  const { ccTemplatesAdapter } = await import("./crawl-cctemplates.mjs");
  const root = mkdtempSync(join(tmpdir(), "armory-it-"));
  try {
    const dir = join(root, "cli-tool", "components", "agents", "dev");
    mkdirSync(dir, { recursive: true });
    writeFileSync(join(dir, "reviewer.md"), "---\nname: reviewer\ndescription: Reviews a pull request.\n---\nBody.\n");
    const adapter = ccTemplatesAdapter({ repoDir: root });
    const [item] = await adapter.fetch();
    const { body } = adapter.toComponent(item);
    assert.ok(body.includes("curl -sL https://raw.githubusercontent.com/davila7/claude-code-templates/main/cli-tool/components/agents/dev/reviewer.md -o .claude/agents/reviewer.md"), body);
    assert.ok(!body.includes(root), "no local path in the stub");
  } finally { rmSync(root, { recursive: true, force: true }); }
});

// ── crawl-aimemory: a README it cannot read never wipes the earlier stubs ─────
test("integration: crawl-aimemory keeps earlier stubs when no row parses", async () => {
  const { copyFileSync, realpathSync } = await import("node:fs");
  const { spawnSync } = await import("node:child_process");
  const { pathToFileURL } = await import("node:url");
  const root = realpathSync(mkdtempSync(join(tmpdir(), "armory-it-")));
  try {
    mkdirSync(join(root, "ingest"));
    for (const f of ["crawl-aimemory.mjs", "crawl.mjs", "catalog.mjs"]) {
      copyFileSync(new URL(`./${f}`, import.meta.url), join(root, "ingest", f));
    }
    const earlier = join(root, "incoming", "aimemory", "cognee.md");
    mkdirSync(join(root, "incoming", "aimemory"), { recursive: true });
    writeFileSync(earlier, "earlier stub");
    const mock = join(root, "mock-fetch.mjs");
    writeFileSync(mock, `globalThis.fetch = async () => ({ ok: true, text: async () => "| Tool | Source |" });\n`);
    const run = spawnSync(process.execPath,
      ["--import", pathToFileURL(mock).href, join(root, "ingest", "crawl-aimemory.mjs"), "--apply"], { encoding: "utf8" });
    assert.equal(run.status, 1, "the run still fails");
    assert.ok(existsSync(earlier), "the earlier stub is still there");
  } finally { rmSync(root, { recursive: true, force: true }); }
});

// ── a missing clone fails the wshobson crawl and leaves the last run's stubs ───
test("integration: crawl-wshobson --apply with a missing clone fails and deletes nothing", async () => {
  const { spawnSync } = await import("node:child_process");
  const { realpathSync } = await import("node:fs");
  // The real path: the script runs main() only when its URL equals the path it was started with.
  const root = realpathSync(mkdtempSync(join(tmpdir(), "armory-it-")));
  try {
    mkdirSync(join(root, "ingest"), { recursive: true });
    for (const f of ["crawl-wshobson.mjs", "crawl.mjs", "catalog.mjs"]) {
      writeFileSync(join(root, "ingest", f), readFileSync(new URL(`./${f}`, import.meta.url), "utf8"));
    }
    mkdirSync(join(root, "incoming", "wshobson"), { recursive: true });
    const kept = join(root, "incoming", "wshobson", "kept.md");
    writeFileSync(kept, validStub("kept"));
    const run = spawnSync(process.execPath, [join(root, "ingest", "crawl-wshobson.mjs"), "--agents", join(root, "no-clone"), "--apply"], { encoding: "utf8" });
    assert.equal(run.status, 2, "a missing source is a failure");
    assert.match(run.stderr, /source folder not found/);
    assert.ok(existsSync(kept), "the last run's stub is still there");
  } finally { rmSync(root, { recursive: true, force: true }); }
});

// ── vendor.mjs deletes nothing when a source cannot be cloned. It runs as a copy inside a throwaway folder ──
test("integration: vendor keeps the gear on disk and fails when a clone fails", async () => {
  const { spawnSync } = await import("node:child_process");
  const root = mkdtempSync(join(tmpdir(), "armory-it-"));
  try {
    mkdirSync(join(root, "ingest"));
    const script = join(root, "ingest", "vendor.mjs");
    const src = readFileSync(new URL("./vendor.mjs", import.meta.url), "utf8");
    writeFileSync(script, src.replaceAll('"/tmp/', `"${join(root, "clones")}/`));
    const kept = join(root, "skills", "demo", "SKILL.md");
    mkdirSync(join(root, "skills", "demo"), { recursive: true });
    writeFileSync(kept, "---\nname: demo\n---\n# Demo\n");
    // A git that always fails, first on the PATH: no network is touched.
    mkdirSync(join(root, "bin"));
    writeFileSync(join(root, "bin", "git"), "#!/bin/sh\nexit 1\n", { mode: 0o755 });
    const env = { ...process.env, PATH: `${join(root, "bin")}:${process.env.PATH}` };
    const run = spawnSync(process.execPath, [script, "--apply"], { encoding: "utf8", env });
    assert.ok(existsSync(kept), "the skill on disk is still there");
    assert.equal(run.status, 1, "the run reports the failure");
    assert.match(run.stderr, /could not clone .*anthropics\/skills/);
  } finally { rmSync(root, { recursive: true, force: true }); }
});

// ── a link in an upstream repository never pulls in a file from this computer ──
test("integration: vendor does not follow links out of a clone", async () => {
  const { spawnSync } = await import("node:child_process");
  const { symlinkSync } = await import("node:fs");
  const root = mkdtempSync(join(tmpdir(), "armory-it-"));
  try {
    const clones = join(root, "clones", "armory-vendor");
    for (const d of ["anthropic-skills", "obra-superpowers", "wshobson-agents", "wshobson-commands", "voltagent", "dl-ezo", "davila7", "patrickjs", "disler"]) {
      mkdirSync(join(clones, `armory-${d}`), { recursive: true });
    }
    mkdirSync(join(root, "ingest"));
    const script = join(root, "ingest", "vendor.mjs");
    const src = readFileSync(new URL("./vendor.mjs", import.meta.url), "utf8");
    writeFileSync(script, src.replaceAll('"/tmp/', `"${join(root, "clones")}/`));
    mkdirSync(join(root, "private"));
    writeFileSync(join(root, "private", "notes.md"), "private text\n");
    const plugin = join(clones, "armory-wshobson-agents", "plugins", "x");
    mkdirSync(join(plugin, "agents"), { recursive: true });
    writeFileSync(join(plugin, "agents", "reviewer.md"), "a real agent\n");
    symlinkSync(join(root, "private", "notes.md"), join(plugin, "agents", "linked.md"));
    symlinkSync(join(root, "private"), join(plugin, "commands"), "dir");
    const run = spawnSync(process.execPath, [script, "--apply"], { encoding: "utf8" });
    assert.equal(run.status, 0, run.stderr);
    assert.deepEqual(readdirSync(join(root, "subagents")), ["reviewer.md"], "the linked file is not copied");
    assert.deepEqual(readdirSync(join(root, "workflows")), [], "nor is a linked folder");
  } finally { rmSync(root, { recursive: true, force: true }); }
});

// ── two rows that share one PyPI package are each checked against their own repository ─
test("integration: check-installs checks a shared PyPI package against each row's own repository", async () => {
  const { copyFileSync } = await import("node:fs");
  const { execFileSync } = await import("node:child_process");
  const { fileURLToPath, pathToFileURL } = await import("node:url");
  const root = mkdtempSync(join(tmpdir(), "armory-it-"));
  try {
    for (const d of ["scripts", "brain/components/mcps", "web/src/data"]) mkdirSync(join(root, d), { recursive: true });
    const script = join(root, "scripts", "check-installs.mjs");
    copyFileSync(fileURLToPath(new URL("../scripts/check-installs.mjs", import.meta.url)), script);
    // PyPI's answer, without the network: the package lists both repositories.
    const mock = join(root, "mock.mjs");
    const info = { home_page: "https://github.com/acme/old", project_urls: { Source: "https://github.com/acme/new" } };
    writeFileSync(mock, `globalThis.fetch = async () => Response.json(${JSON.stringify({ info })});`);
    const components = ["old", "new"].map((name) => {
      writeFileSync(join(root, "brain", "components", "mcps", `${name}.md`), "## How to install / invoke\nuvx acme-tool\n");
      return { name, type: "mcps", source_url: `https://github.com/acme/${name}`, path: `components/mcps/${name}.md` };
    });
    writeFileSync(join(root, "catalog.json"), JSON.stringify({ components }));
    execFileSync(process.execPath, ["--import", pathToFileURL(mock).href, script, "--write"], { encoding: "utf8" });
    const { rows } = JSON.parse(readFileSync(join(root, "web", "src", "data", "install-check.json"), "utf8"));
    assert.equal(rows["mcps/old"].match, true);
    assert.equal(rows["mcps/new"].match, true, "the second row is not judged by the first row's repository");
  } finally { rmSync(root, { recursive: true, force: true }); }
});

// ── a registry that does not answer never replaces the last good check ────────
test("integration: check-installs --write keeps the last file and fails when a registry lookup fails", async () => {
  const { spawnSync } = await import("node:child_process");
  const { pathToFileURL } = await import("node:url");
  const root = mkdtempSync(join(tmpdir(), "armory-it-"));
  try {
    for (const d of ["scripts", "brain/components/mcps", "web/src/data"]) mkdirSync(join(root, d), { recursive: true });
    const script = join(root, "scripts", "check-installs.mjs");
    copyFileSync(new URL("../scripts/check-installs.mjs", import.meta.url), script);
    const mock = join(root, "mock.mjs");
    writeFileSync(mock, "globalThis.fetch = async () => new Response('', { status: 503 });\n");
    writeFileSync(join(root, "brain", "components", "mcps", "widgets.md"), "## How to install / invoke\nnpx -y acme-widgets\n");
    writeFileSync(join(root, "catalog.json"), JSON.stringify({ components: [
      { name: "widgets", type: "mcps", source_url: "https://github.com/acme/widgets", path: "components/mcps/widgets.md" }] }));
    const file = join(root, "web", "src", "data", "install-check.json");
    const earlier = JSON.stringify({ rows: { "mcps/widgets": { command: "npx", package: "acme-widgets", match: true } } });
    writeFileSync(file, earlier);
    const run = spawnSync(process.execPath, ["--import", pathToFileURL(mock).href, script, "--write"], { encoding: "utf8" });
    assert.equal(readFileSync(file, "utf8"), earlier, "the last good answers are still there");
    assert.equal(run.status, 1, "the run reports the failure");
    assert.match(run.stderr, /1 registry lookups failed/);
  } finally { rmSync(root, { recursive: true, force: true }); }
});

// ── unit: mcps/<slug>.json never names a package nobody checked (CP166) ───────
test("unit: deriveInstall shows a checked package only, and clones repositories only", () => {
  const install = (name, source_url, source_repo = "", checked = {}) => deriveInstall({ name, source_url, source_repo }, checked);
  const clone = (url) => `# git clone --depth 1 ${url}\n# See source for mcpServers config block`;
  const github = "https://github.com/github/github-mcp-server";
  // The real check file: npm's github-mcp-server is another publisher's package.
  assert.equal(deriveInstall({ name: "github-mcp", source_url: github, source_repo: "github/github-mcp-server" }), clone(github));

  const row = { command: "npx", package: "@acme/widgets", repository: "acme/widgets-mcp", match: true };
  const acme = "https://github.com/Acme/widgets-mcp";
  assert.equal(install("w", acme, "", { "mcps/w": row }), "npx -y @acme/widgets");
  // Known malware stays listed as a warning, so its card gives no way to get it, checked package or not.
  assert.equal(deriveInstall({ name: "w", description: "DO NOT INSTALL. It is malware.", source_url: acme }, { "mcps/w": row }), "# Do not install it: the description says why");
  assert.equal(install("w", acme, "", { "mcps/w": { ...row, command: "uvx", package: "widgets" } }), "uvx widgets");
  assert.equal(install("w", acme, "", { "mcps/w": { ...row, match: false } }), clone(acme), "a failed check shows no package");
  assert.equal(install("w", "https://github.com/else/w-mcp", "", { "mcps/w": row }), clone("https://github.com/else/w-mcp"),
    "a check of another repository does not count");

  assert.equal(install("p", "https://github.com/posthog/posthog/tree/HEAD/services/mcp"), clone("https://github.com/posthog/posthog"));
  assert.equal(install("g", "https://gitlab.com/a/b/-/tree/main/mcp", "a/b"), clone("https://gitlab.com/a/b"));
  assert.equal(install("s", "https://mcp.so/server/s/o", "o/s"), clone("https://github.com/o/s"));
  assert.equal(install("s", "https://mcp.so/server/s/o"), "# No install command on file. See https://mcp.so/server/s/o");
  assert.equal(install("s", ""), "# No source available. Check the brain page for details");
});

test("unit: cc-templates reads a description written as a YAML block", async () => {
  const { ccTemplatesAdapter } = await import("./crawl-cctemplates.mjs");
  const root = mkdtempSync(join(tmpdir(), "armory-it-"));
  try {
    const dir = join(root, "cli-tool", "components", "skills", "dev", "pdf-tools");
    mkdirSync(dir, { recursive: true });
    writeFileSync(join(dir, "SKILL.md"), "---\nname: pdf-tools\ndescription: >-\n  Reads and fills PDF forms,\n  page by page.\nlicense: MIT\n---\nBody.\n");
    const adapter = ccTemplatesAdapter({ repoDir: root });
    const [item] = await adapter.fetch();
    assert.equal(adapter.toComponent(item).frontmatter.description, "Reads and fills PDF forms, page by page.");
  } finally { rmSync(root, { recursive: true, force: true }); }
});

// ── crawl-anthropic: a quoted SKILL.md description loses its YAML quotes ──────
test("unit: crawl-anthropic reads a quoted description without its YAML quotes", async () => {
  const root = mkdtempSync(join(tmpdir(), "armory-it-"));
  const before = process.env.ANTHROPIC_CLONES;
  try {
    const dir = join(root, "anthropic-skills", "skills", "pptx");
    mkdirSync(dir, { recursive: true });
    writeFileSync(join(dir, "SKILL.md"), '---\nname: pptx\ndescription: "Use when the user says \\"make a deck\\" or opens a .pptx file."\n---\n# PPTX\n');
    process.env.ANTHROPIC_CLONES = root; // read once, when the module loads
    const { extractSkills } = await import("./crawl-anthropic.mjs");
    const [stub] = extractSkills();
    assert.equal(stub.frontmatter.description, 'Use when the user says "make a deck" or opens a .pptx file.');
  } finally {
    if (before === undefined) delete process.env.ANTHROPIC_CLONES; else process.env.ANTHROPIC_CLONES = before;
    rmSync(root, { recursive: true, force: true });
  }
});

// ── crawl-anthropic: a hidden HTML comment is not a server's description ──────
test("unit: crawl-anthropic skips an HTML comment at the top of a README", async () => {
  const { readmeWhen } = await import("./crawl-anthropic.mjs?readme-comment");
  const readme = (comment) => `# Fetch MCP Server\n\n${comment}\n\nA server that fetches web pages for an agent.\n`;
  for (const comment of ["<!-- mcp-name: io.github.modelcontextprotocol/server-fetch -->", "<!--\nmcp-name: io.github.modelcontextprotocol/server-fetch\n-->"]) {
    assert.equal(readmeWhen(readme(comment), "fetch"), "A server that fetches web pages for an agent.");
  }
});

// ── a browse card says what the catalog row says ──
test("integration: surface reads a note with Windows line endings, a null and a comment as the catalog does", async () => {
  const { spawnSync } = await import("node:child_process");
  const root = realpathSync(mkdtempSync(join(tmpdir(), "armory-it-")));
  try {
    for (const d of ["ingest", "web/src/data", "brain/components/mcps", "brain/components/evals"]) mkdirSync(join(root, d), { recursive: true });
    for (const f of ["surface.mjs", "catalog.mjs"]) copyFileSync(new URL(`./${f}`, import.meta.url), join(root, "ingest", f));
    writeFileSync(join(root, "web", "src", "data", "install-check.json"), JSON.stringify({ rows: {} }));
    writeFileSync(join(root, "catalog.json"), JSON.stringify({ generated_at: "2026-09-28T01:30:23.739Z", components: [] }));
    writeFileSync(join(root, "README.md"), "# Armory\n\n![components](badge)\n");
    writeFileSync(join(root, "brain", "components", "mcps", "acme-mcp.md"), validStub("acme-mcp").replaceAll("\n", "\r\n"));
    writeFileSync(join(root, "brain", "components", "evals", "acme-eval.md"),
      validStub("acme-eval").replace("type: mcps", "type: evals").replace("license: MIT", "source_repo: null\nlicense: MIT  # SPDX id"));
    const run = spawnSync(process.execPath, [join(root, "ingest", "surface.mjs"), "--apply"], { encoding: "utf8" });
    assert.equal(run.status, 0, run.stderr);
    const config = JSON.parse(readFileSync(join(root, "mcps", "acme-mcp.json"), "utf8"));
    assert.equal(config.source_url, "https://github.com/acme/acme-mcp");
    assert.match(config.description, /^acme-mcp exposes .* cursor pagination\.$/);
    assert.match(config.install, /^# git clone --depth 1 https:\/\/github\.com\/acme\/acme-mcp\n/);
    const card = readFileSync(join(root, "evals", "acme-eval.md"), "utf8");
    assert.match(card, /^license: MIT$/m, "the comment is not part of the license");
    assert.doesNotMatch(card, /null/, "an empty value is not the word null");
  } finally { rmSync(root, { recursive: true, force: true }); }
});

// ── a vendored skill keeps the subfolders its SKILL.md calls ──────────────────
test("integration: vendor copies the subfolders of a skill", async () => {
  const { spawnSync } = await import("node:child_process");
  const root = mkdtempSync(join(tmpdir(), "armory-it-"));
  try {
    const clones = join(root, "clones", "armory-vendor");
    for (const d of ["anthropic-skills", "obra-superpowers", "wshobson-agents", "wshobson-commands", "voltagent", "dl-ezo", "davila7", "patrickjs", "disler"]) {
      mkdirSync(join(clones, `armory-${d}`), { recursive: true });
    }
    mkdirSync(join(root, "ingest"));
    const script = join(root, "ingest", "vendor.mjs");
    const src = readFileSync(new URL("./vendor.mjs", import.meta.url), "utf8");
    writeFileSync(script, src.replaceAll('"/tmp/', `"${join(root, "clones")}/`));
    const skill = join(clones, "armory-anthropic-skills", "skills", "demo");
    mkdirSync(join(skill, "scripts", "lib"), { recursive: true });
    writeFileSync(join(skill, "SKILL.md"), "---\nname: demo\n---\nRun python scripts/run.py\n");
    writeFileSync(join(skill, "scripts", "run.py"), "print(1)\n");
    const bytes = Buffer.from([0x00, 0xff, 0xfe, 0x0a]);
    writeFileSync(join(skill, "scripts", "lib", "data.bin"), bytes);
    const run = spawnSync(process.execPath, [script, "--apply"], { encoding: "utf8" });
    assert.equal(run.status, 0, run.stderr);
    const out = join(root, "skills", "demo", "scripts");
    assert.ok(existsSync(join(out, "run.py")), "the script SKILL.md calls is there");
    assert.match(readFileSync(join(out, "run.py"), "utf8"), /print\(1\)/);
    assert.ok(readFileSync(join(out, "lib", "data.bin")).equals(bytes), "a deeper file is unchanged");
  } finally { rmSync(root, { recursive: true, force: true }); }
});

// ── a feed tool linked by a folder gets its repository's row ──────────────────
test("integration: the contributor feed points a new row at the repository, not at a folder inside it", () => {
  const root = realpathSync(mkdtempSync(join(tmpdir(), "armory-it-")));
  try {
    // A copy in a throw-away root, so --apply never writes to the real brain, catalog or incoming/.
    for (const d of ["scripts", "ingest", "lib", "bin"]) mkdirSync(join(root, d));
    for (const f of ["scripts/ingest-sentinel-feed.mjs", "ingest/crawl.mjs", "ingest/catalog.mjs", "ingest/tested.mjs", "ingest/shelf.mjs", "ingest/credit.mjs", "lib/rank.mjs"]) {
      copyFileSync(new URL(`../${f}`, import.meta.url), join(root, f));
    }
    writeFileSync(join(root, "bin", "gh"), "#!/bin/sh\necho '{\"data\":{}}'\n", { mode: 0o755 }); // no network
    writeFileSync(join(root, "catalog.json"), JSON.stringify({ components: [] }));
    const feed = join(root, "feed.json");
    writeFileSync(feed, JSON.stringify({ new: [{ name: "Kit", urls: ["https://github.com/acme/kit/tree/main/packages/core"], mentions: 4, stars: 500 }] }));
    execFileSync(process.execPath, [join(root, "scripts", "ingest-sentinel-feed.mjs"), "--feed", feed, "--apply"],
      { encoding: "utf8", env: { ...process.env, PATH: `${join(root, "bin")}:${process.env.PATH}` } });
    const fm = parseFrontmatter(readFileSync(join(root, "incoming", "sentinel", "acme-kit.md"), "utf8"));
    assert.equal(fm.source_repo, "acme/kit");
    assert.equal(fm.source_url, "https://github.com/acme/kit");
  } finally { rmSync(root, { recursive: true, force: true }); }
});

// ── one mcp.so listing named with digits does not stop the crawl ──────────────
test("integration: the mcpso crawler survives an all-digit slug and writes every server", async () => {
  const { spawnSync } = await import("node:child_process");
  const { realpathSync, readdirSync } = await import("node:fs");
  const { pathToFileURL } = await import("node:url");
  // A copy of the crawler in a throw-away root, so --apply never writes to the real incoming/.
  const root = realpathSync(mkdtempSync(join(tmpdir(), "armory-it-")));
  try {
    mkdirSync(join(root, "ingest"));
    for (const f of ["crawl-mcpso.mjs", "crawl.mjs", "catalog.mjs"]) {
      writeFileSync(join(root, "ingest", f), readFileSync(new URL(`./${f}`, import.meta.url), "utf8"));
    }
    const index = "<loc>https://mcp.so/sitemap.xml?section=servers</loc>";
    const page = ["redis", "12306", "time"].map((s) => `<loc>https://mcp.so/servers/${s}</loc>`).join("");
    const mock = join(root, "mock-fetch.mjs");
    writeFileSync(mock, `globalThis.fetch = async (url) => ({ ok: true, text: async () =>
      url.includes("page=1") ? ${JSON.stringify(page)} : url.includes("page=") ? "" : ${JSON.stringify(index)} });\n`);
    const run = spawnSync(process.execPath,
      ["--import", pathToFileURL(mock).href, join(root, "ingest", "crawl-mcpso.mjs"), "--apply"], { encoding: "utf8" });
    assert.equal(run.status, 0, run.stderr);
    assert.deepEqual(readdirSync(join(root, "incoming", "mcpso")).sort(), ["mcp-12306.md", "redis.md", "time.md"]);
  } finally { rmSync(root, { recursive: true, force: true }); }
});

// ── the source comment never names a licence the skill does not have ───────────
test("integration: vendor does not stamp a proprietary Anthropic skill as MIT", async () => {
  const { spawnSync } = await import("node:child_process");
  const root = mkdtempSync(join(tmpdir(), "armory-it-"));
  try {
    const clones = join(root, "clones", "armory-vendor");
    for (const d of ["anthropic-skills", "obra-superpowers", "wshobson-agents", "wshobson-commands", "voltagent", "dl-ezo", "davila7", "patrickjs", "disler"]) {
      mkdirSync(join(clones, `armory-${d}`), { recursive: true });
    }
    mkdirSync(join(root, "ingest"));
    const script = join(root, "ingest", "vendor.mjs");
    const src = readFileSync(new URL("./vendor.mjs", import.meta.url), "utf8");
    writeFileSync(script, src.replaceAll('"/tmp/', `"${join(root, "clones")}/`));
    const skill = join(clones, "armory-anthropic-skills", "skills", "pdf");
    mkdirSync(skill, { recursive: true });
    writeFileSync(join(skill, "SKILL.md"), "---\nname: pdf\nlicense: Proprietary. LICENSE.txt has complete terms\n---\n# PDF\n");
    const run = spawnSync(process.execPath, [script, "--apply"], { encoding: "utf8" });
    assert.equal(run.status, 0, run.stderr);
    const written = readFileSync(join(root, "skills", "pdf", "SKILL.md"), "utf8");
    assert.match(written, /source: anthropics\/skills .* vendored by Armory/);
    assert.doesNotMatch(written, /\bMIT\b/);
  } finally { rmSync(root, { recursive: true, force: true }); }
});

// ── reorg.mjs never deletes a subfolder it did not merge ──────────────────────
test("integration: reorg --apply keeps a source folder that still holds a subfolder", async () => {
  const { spawnSync } = await import("node:child_process");
  const root = mkdtempSync(join(tmpdir(), "armory-it-"));
  try {
    // reorg.mjs works on the folder above its own, so a copy in the sandbox never touches the repository.
    mkdirSync(join(root, "ingest"), { recursive: true });
    const script = join(root, "ingest", "reorg.mjs");
    writeFileSync(script, readFileSync(new URL("./reorg.mjs", import.meta.url), "utf8"));
    mkdirSync(join(root, "agents", "typescript"), { recursive: true });
    writeFileSync(join(root, "agents", "reviewer.md"), "a real agent\n");
    writeFileSync(join(root, "agents", "typescript", "style.md"), "a nested agent\n");
    const run = spawnSync(process.execPath, [script, "--apply"], { encoding: "utf8" });
    assert.equal(run.status, 0, run.stderr);
    assert.ok(existsSync(join(root, "subagents", "reviewer.md")), "the top-level file is merged");
    assert.ok(existsSync(join(root, "agents", "typescript", "style.md")), "the nested file is not deleted");
  } finally { rmSync(root, { recursive: true, force: true }); }
});

// ── vendor.mjs keeps frontmatter first with Windows line endings. It runs as a copy inside a throwaway folder ──
test("integration: vendor keeps CRLF frontmatter at the top of a skill", async () => {
  const { spawnSync } = await import("node:child_process");
  const root = mkdtempSync(join(tmpdir(), "armory-it-"));
  try {
    const clones = join(root, "clones", "armory-vendor");
    for (const d of ["anthropic-skills", "obra-superpowers", "wshobson-agents", "wshobson-commands", "voltagent", "dl-ezo", "davila7", "patrickjs", "disler"]) {
      mkdirSync(join(clones, `armory-${d}`), { recursive: true });
    }
    mkdirSync(join(root, "ingest"));
    const script = join(root, "ingest", "vendor.mjs");
    const src = readFileSync(new URL("./vendor.mjs", import.meta.url), "utf8");
    writeFileSync(script, src.replaceAll('"/tmp/', `"${join(root, "clones")}/`));
    const skills = join(clones, "armory-anthropic-skills", "skills");
    for (const [name, eol] of [["crlf", "\r\n"], ["lf", "\n"]]) {
      mkdirSync(join(skills, name), { recursive: true });
      writeFileSync(join(skills, name, "SKILL.md"), ["---", `name: ${name}`, "---", "# Demo", ""].join(eol));
    }
    const run = spawnSync(process.execPath, [script, "--apply"], { encoding: "utf8" });
    assert.equal(run.status, 0, run.stderr);
    for (const name of ["crlf", "lf"]) {
      const written = readFileSync(join(root, "skills", name, "SKILL.md"), "utf8");
      assert.equal(parseFrontmatter(written).name, name, `${name}: the frontmatter is still first`);
      assert.match(written, /---\r?\n<!-- source: anthropics\/skills .* vendored by Armory -->\n# Demo/);
    }
  } finally { rmSync(root, { recursive: true, force: true }); }
});

// ── a hook's config and the script it runs keep one name ──────────────────────
test("integration: vendor keeps a hook's script under the name its config runs", async () => {
  const { spawnSync } = await import("node:child_process");
  const root = mkdtempSync(join(tmpdir(), "armory-it-"));
  try {
    const clones = join(root, "clones", "armory-vendor");
    for (const d of ["anthropic-skills", "obra-superpowers", "wshobson-agents", "wshobson-commands", "voltagent", "dl-ezo", "davila7", "patrickjs", "disler"]) {
      mkdirSync(join(clones, `armory-${d}`), { recursive: true });
    }
    mkdirSync(join(root, "ingest"));
    const script = join(root, "ingest", "vendor.mjs");
    const src = readFileSync(new URL("./vendor.mjs", import.meta.url), "utf8");
    writeFileSync(script, src.replaceAll('"/tmp/', `"${join(root, "clones")}/`));
    const hooks = join(clones, "armory-davila7", "cli-tool", "components", "hooks");
    for (const [dir, text] of [["a", "print(1)\n"], ["b", "print(2)\n"]]) {
      mkdirSync(join(hooks, dir), { recursive: true });
      writeFileSync(join(hooks, dir, "guard.py"), text);
    }
    writeFileSync(join(hooks, "a", "guard.json"), JSON.stringify({ command: "python3 .claude/hooks/guard.py" }));
    const run = spawnSync(process.execPath, [script, "--apply"], { encoding: "utf8" });
    assert.equal(run.status, 0, run.stderr);
    assert.deepEqual(readdirSync(join(root, "hooks")).sort(), ["guard-2.py", "guard.json", "guard.py"],
      "only a second guard.py takes the suffix");
  } finally { rmSync(root, { recursive: true, force: true }); }
});

// ── the star refresh reads the slice read longest ago, not the slice of the weekday ─
test("integration: seven backfill-stars runs re-ask every repository, and a skipped night is caught up", async () => {
  const { copyFileSync } = await import("node:fs");
  const { execFileSync } = await import("node:child_process");
  const { delimiter, dirname } = await import("node:path");
  const { fileURLToPath } = await import("node:url");
  const root = mkdtempSync(join(tmpdir(), "armory-it-"));
  try {
    for (const d of ["scripts", "bin", "brain/lookup"]) mkdirSync(join(root, d), { recursive: true });
    const script = join(root, "scripts", "backfill-stars.mjs");
    copyFileSync(fileURLToPath(new URL("../scripts/backfill-stars.mjs", import.meta.url)), script);
    // A stand-in `gh` that answers 5 stars and 5 forks for every repository asked. No network.
    writeFileSync(join(root, "bin", "gh"), `#!/usr/bin/env node
const data = { rateLimit: { cost: 1, remaining: 5000 } };
for (const m of process.argv.at(-1).matchAll(/(a[0-9]+): repository/g)) data[m[1]] = { stargazerCount: 5, forkCount: 5, pushedAt: null };
console.log(JSON.stringify({ data }));
`, { mode: 0o755 });
    const catalog = join(root, "catalog.json");
    const components = Array.from({ length: 140 }, (_, i) =>
      ({ name: `r${i}`, type: "mcps", source_url: `https://github.com/acme/repo-${i}`, stars: 1, forks: 1 }));
    writeFileSync(catalog, JSON.stringify({ components }));
    const env = { ...process.env, PATH: [join(root, "bin"), dirname(process.execPath), process.env.PATH].join(delimiter) };
    const run = (...args) => execFileSync(process.execPath, [script, ...args], { encoding: "utf8", env });

    for (let i = 0; i < 7; i += 1) run("--apply");
    const stale = JSON.parse(readFileSync(catalog, "utf8")).components.filter((c) => c.stars !== 5);
    assert.equal(stale.length, 0, `${stale.length} repositories were never re-asked in seven runs`);

    // A log from before entries named their slice: the night three days ago was skipped, so its slice is due.
    const today = Math.floor(Date.now() / 86_400_000);
    const read = (ago) => ({ date: new Date((today - ago) * 86_400_000).toISOString().slice(0, 10), repos: 20, of: 140 });
    writeFileSync(join(root, "brain", "lookup", "github-reads.json"), JSON.stringify({ reads: [10, 6, 5, 4, 2, 1, 0].map(read) }));
    assert.ok(run().includes(`slice ${((today - 3) % 7) + 1} of 7`), "the skipped night's slice is read next");
  } finally { rmSync(root, { recursive: true, force: true }); }
});

// ── unit: a new row carries the day it was crawled, not a date fixed in the code ─
test("unit: the glama, mcpso, pulsemcp and smithery crawlers stamp the day of the crawl", () => {
  for (const source of ["glama", "mcpso", "pulsemcp", "smithery"]) {
    const src = readFileSync(new URL(`./crawl-${source}.mjs`, import.meta.url), "utf8");
    assert.match(src, /^const VERIFIED_AT = new Date\(\)\.toISOString\(\)\.slice\(0, 10\);/m, `crawl-${source}.mjs`);
  }
});

test("unit: cc-templates never uses a line of JSON as a description", async () => {
  const { ccTemplatesAdapter } = await import("./crawl-cctemplates.mjs");
  const root = mkdtempSync(join(tmpdir(), "armory-it-"));
  try {
    const dir = join(root, "cli-tool", "components", "mcps", "dev");
    mkdirSync(dir, { recursive: true });
    writeFileSync(join(dir, "widgets.json"), JSON.stringify({ mcpServers: { widgets: { command: "npx" } } }, null, 2));
    const adapter = ccTemplatesAdapter({ repoDir: root });
    const [item] = await adapter.fetch();
    assert.equal(adapter.toComponent(item).frontmatter.description, "mcps template: widgets (dev)");
  } finally { rmSync(root, { recursive: true, force: true }); }
});

// ── an mcp.so row links to the page the sitemap lists, not to a rebuilt address ─
test("integration: the mcpso crawler keeps the /servers/<slug> address the sitemap gives", async () => {
  const { spawnSync } = await import("node:child_process");
  const { realpathSync } = await import("node:fs");
  const { pathToFileURL } = await import("node:url");
  // A copy of the crawler in a throw-away root, so --apply never writes to the real incoming/.
  const root = realpathSync(mkdtempSync(join(tmpdir(), "armory-it-")));
  try {
    mkdirSync(join(root, "ingest"));
    for (const f of ["crawl-mcpso.mjs", "crawl.mjs", "catalog.mjs"]) {
      writeFileSync(join(root, "ingest", f), readFileSync(new URL(`./${f}`, import.meta.url), "utf8"));
    }
    const index = "<loc>https://mcp.so/sitemap.xml?section=servers</loc>";
    const page = "<loc>https://mcp.so/servers/firecrawl-firecrawl</loc>";
    const mock = join(root, "mock-fetch.mjs");
    writeFileSync(mock, `globalThis.fetch = async (url) => ({ ok: true, text: async () =>
      url.includes("page=1") ? ${JSON.stringify(page)} : url.includes("page=") ? "" : ${JSON.stringify(index)} });\n`);
    const run = spawnSync(process.execPath,
      ["--import", pathToFileURL(mock).href, join(root, "ingest", "crawl-mcpso.mjs"), "--apply"], { encoding: "utf8" });
    assert.equal(run.status, 0, run.stderr);
    const stub = readFileSync(join(root, "incoming", "mcpso", "firecrawl-firecrawl.md"), "utf8");
    assert.equal(parseFrontmatter(stub).source_url, "https://mcp.so/servers/firecrawl-firecrawl");
    assert.ok(stub.includes("(https://mcp.so/servers/firecrawl-firecrawl)"), "the install link is the same page");
  } finally { rmSync(root, { recursive: true, force: true }); }
});

// ── an adopted orphan keeps every field the catalog carries for it ─
test("integration: adopt-orphan-components keeps an orphan's title, forks and pushed_at", async () => {
  const { copyFileSync } = await import("node:fs");
  const { execFileSync } = await import("node:child_process");
  const { fileURLToPath } = await import("node:url");
  const root = mkdtempSync(join(tmpdir(), "armory-it-"));
  try {
    mkdirSync(join(root, "scripts"));
    const script = join(root, "scripts", "adopt-orphan-components.mjs");
    copyFileSync(fileURLToPath(new URL("../scripts/adopt-orphan-components.mjs", import.meta.url)), script);
    writeFileSync(join(root, "catalog.json"), JSON.stringify({ components: [] }));
    const from = join(root, "from.json");
    writeFileSync(from, JSON.stringify({ components: [{ name: "acme-2", type: "cli", title: "acme", description: "A tool.",
      source_url: "https://github.com/acme/acme", eval_score: 1, forks: 500, pushed_at: "2026-09-01T00:00:00Z" }] }));
    execFileSync(process.execPath, [script, "--from", from, "--apply"], { encoding: "utf8" });
    const fm = parseFrontmatter(readFileSync(join(root, "brain", "components", "clis-tools", "acme-2.md"), "utf8"));
    assert.equal(fm.title, "acme");
    assert.equal(fm.forks, 500);
    assert.equal(fm.pushed_at, "2026-09-01T00:00:00Z");
    assert.equal(fm.eval_score, 1);
  } finally { rmSync(root, { recursive: true, force: true }); }
});

// ── the mega-crawl's replace keeps a note's title (CP143) ─────────────────────
// promoteAll (promote.mjs --all) replaces an imported note when a richer stub of the same component arrives. The
// Playwright MCP row is a PulseMCP import whose title was set by hand, and no crawl source writes a title, so the
// replace carries the title line over; every other line is the stub's.
test("integration: promoteAll replacing the Playwright MCP row keeps title: microsoft-playwright-mcp", () => {
  const root = mkdtempSync(join(tmpdir(), "armory-it-"));
  try {
    const components = join(root, "components");
    const incoming = join(root, "incoming");
    mkdirSync(join(components, "mcps"), { recursive: true });
    mkdirSync(join(incoming, "pulsemcp-full"), { recursive: true });
    const note = readFileSync(new URL("../brain/components/mcps/microsoft-playwright.md", import.meta.url), "utf8");
    assert.match(note, /^title: microsoft-playwright-mcp$/m, "the brain's note carries the title");
    const notePath = join(components, "mcps", "microsoft-playwright.md");
    writeFileSync(notePath, note);
    const stub = `---
name: microsoft-playwright
type: mcps
description: >
  Playwright MCP server from Microsoft: an agent drives a real browser through structured accessibility snapshots rather than screenshots, with navigation, clicks, typing, tabs and file uploads.
source_repo: microsoft/playwright-mcp
source_url: https://github.com/microsoft/playwright-mcp
license: Apache-2.0
cli_compat: [claude, codex, cursor, gemini, opencode]
maturity: beta
stars: 36722
verified_at: 2026-09-27
related: []
tags: [mcp, pulsemcp]
---
## Notes
Discovered via the PulseMCP registry (https://www.pulsemcp.com/servers/microsoft-playwright).
`;
    const stubPath = join(incoming, "pulsemcp-full", "microsoft-playwright.md");
    writeFileSync(stubPath, stub);
    // The CLI's source order up to pulsemcp-full: the stub ties the note on source and wins on its longer description.
    const sources = ["anthropic-official", "anthropic-skills", "pulsemcp-full"];

    const lines = [];
    promoteAll(incoming, components, sources, { dryRun: true, quiet: false, log: (l) => lines.push(l) });
    assert.ok(lines.some((l) => l.includes("would REPLACE") && l.endsWith(notePath)), lines.join("\n"));
    assert.ok(lines.includes("    keeps title: microsoft-playwright-mcp"), lines.join("\n"));
    assert.equal(readFileSync(notePath, "utf8"), note, "a dry run writes nothing");

    promoteAll(incoming, components, sources, { dryRun: false, log: silent });
    const written = readFileSync(notePath, "utf8");
    assert.equal(parseFrontmatter(written).title, "microsoft-playwright-mcp");
    const expected = stub.replace("name: microsoft-playwright\n", "name: microsoft-playwright\ntitle: microsoft-playwright-mcp\n");
    assert.equal(written, expected, "every other line is the stub's");
    assert.ok(!existsSync(stubPath), "the stub is consumed");
  } finally { rmSync(root, { recursive: true, force: true }); }
});

// ── promote --all reads the folder crawl-community writes ─────────────────────
test("integration: promote --all picks up the stubs crawl-community wrote", () => {
  const root = realpathSync(mkdtempSync(join(tmpdir(), "armory-it-")));
  try {
    const put = (path, text) => { mkdirSync(join(root, path, ".."), { recursive: true }); writeFileSync(join(root, path), text); };
    for (const f of ["ingest/crawl-community.mjs", "ingest/crawl.mjs", "ingest/catalog.mjs", "ingest/promote.mjs", "lib/same-component.mjs", "lib/rank.mjs"]) {
      put(f, readFileSync(new URL(`../${f}`, import.meta.url), "utf8"));
    }
    put("ecc/skills/tdd/SKILL.md", "---\nname: tdd\ndescription: Write the failing test first.\n---\n# TDD\n");
    put("ecc/agents/planner.md", "---\nname: planner\ndescription: Plans a change before any code.\n---\n# Planner\n");
    put("ecc/commands/ship.md", "---\ndescription: Ships the current branch.\n---\n# Ship\n");
    put("ecc/rules/common/testing.md", "# Testing Requirements\n");
    put("ecc/hooks/hooks.json", JSON.stringify({ hooks: { PreToolUse: [{ id: "pre:bash", matcher: "Bash", description: "Checks a command" }] } }));
    put("ecc/.mcp.json", JSON.stringify({ mcpServers: { exa: { command: "npx" } } }));
    const env = { ...process.env, ECC_SRC: join(root, "ecc") };
    execFileSync(process.execPath, [join(root, "ingest", "crawl-community.mjs")], { encoding: "utf8", env });
    const out = execFileSync(process.execPath, [join(root, "ingest", "promote.mjs"), "--all"], { encoding: "utf8" });
    assert.match(out, /net-new promoted\s+: 6$/m, out);
  } finally { rmSync(root, { recursive: true, force: true }); }
});

// ── a hand-written note is never replaced through an import that shares its key ─
test("integration: promoteAll keeps a hand-written note when an import beside it shares its normalized name", () => {
  const root = mkdtempSync(join(tmpdir(), "armory-it-"));
  try {
    const components = join(root, "components");
    const incoming = join(root, "incoming");
    mkdirSync(join(components, "mcps"), { recursive: true });
    mkdirSync(join(incoming, "anthropic-official"), { recursive: true });
    const seedPath = join(components, "mcps", "acme-mcp.md");
    const importPath = join(components, "mcps", "acme.md");
    const seed = validStub("acme-mcp");
    writeFileSync(seedPath, seed);
    writeFileSync(importPath, validStub("acme") + "Discovered via the PulseMCP registry.\n");
    writeFileSync(join(incoming, "anthropic-official", "acme-mcp.md"), validStub("acme-mcp") + "The incoming stub.\n");
    promoteAll(incoming, components, ["anthropic-official", "anthropic-skills", "pulsemcp-full"], { dryRun: false, log: silent });
    assert.equal(readFileSync(seedPath, "utf8"), seed, "the hand-written note is untouched");
    assert.ok(existsSync(importPath), "the import beside it is not deleted");
  } finally { rmSync(root, { recursive: true, force: true }); }
});

// ── one list file names many hooks: each is its own component (D-08) ──────────
test("integration: promote enters every hook that one hooks.json lists", () => {
  const { root, incoming, components } = freshSandbox();
  try {
    const hook = (name, path = "hooks/hooks.json") => writeFileSync(join(incoming, `${name}.md`), validStub(name)
      .replace(/^type: mcps$/m, "type: hooks")
      .replace(/^source_url:.*$/m, `source_url: https://github.com/acme/kit/blob/main/${path}`));
    const run = () => promote(incoming, components, { dryRun: false, log: silent });
    hook("pre-bash");
    hook("post-edit");
    assert.deepEqual(run().promoted.map((p) => p.key).sort(), ["post-edit|hooks", "pre-bash|hooks"]);
    hook("session-start"); // added upstream later
    hook("pre-bash"); // listed already
    const again = run();
    assert.deepEqual(again.promoted.map((p) => p.key), ["session-start|hooks"]);
    assert.equal(again.skipped.length, 1, "the same hook is still a duplicate");
    // A .json file that is one component is still one row, whatever it is called.
    hook("run-lint", "templates/run-lint.json");
    hook("run-lint-2", "templates/run-lint.json");
    assert.equal(run().promoted.length, 1, "one file, one row");
  } finally { rmSync(root, { recursive: true, force: true }); }
});

// ── one repository, one row: no second row under another name (CP147 T07) ────
// 2,973 MCP rows came in twice because registries name one server differently (PulseMCP `aaronroef-apple`,
// Glama `apple-mcp`) while the promote step compared names only, and 525 mcp.so pages came in beside a
// GitHub row of the same repository. Both promote paths now key on the repository (lib/same-component.mjs).
function stubFor(name, sourceUrl, sourceRepo = "") {
  return validStub(name)
    .replace(/^source_url:.*$/m, `source_url: ${sourceUrl}${sourceRepo ? `\nsource_repo: ${sourceRepo}` : ""}`);
}

test("integration: promote (the nightly path) adds no second row for a repository already listed", () => {
  const { root, incoming, components } = freshSandbox();
  try {
    mkdirSync(join(components, "mcps"), { recursive: true });
    writeFileSync(join(components, "mcps", "aaronroef-apple.md"), stubFor("aaronroef-apple", "https://github.com/aaronroef/apple-mcp"));
    // Glama's spelling of the same repository: another name, another case, a trailing .git.
    writeFileSync(join(incoming, "apple-mcp.md"), stubFor("apple-mcp", "https://github.com/AaronRoef/apple-mcp.git"));
    // mcp.so's page for it: the repository is only in source_repo.
    writeFileSync(join(incoming, "apple-notes-mcp.md"), stubFor("apple-notes-mcp", "https://mcp.so/server/apple-mcp/aaronroef", "aaronroef/apple-mcp"));
    // A different repository with a similar name is a different product and enters.
    writeFileSync(join(incoming, "apple-music-mcp.md"), stubFor("apple-music-mcp", "https://github.com/someone-else/apple-mcp"));
    const res = promote(incoming, components, { dryRun: false, log: silent });
    assert.deepEqual(res.promoted.map((p) => p.key), ["apple-music-mcp|mcps"], "only the other repository enters");
    assert.equal(res.skipped.length, 2, "both spellings of the listed repository are skipped");
    assert.ok(!existsSync(join(components, "mcps", "apple-mcp.md")));
    assert.ok(!existsSync(join(components, "mcps", "apple-notes-mcp.md")));
  } finally { rmSync(root, { recursive: true, force: true }); }
});

test("integration: promote lists a different product with the same name under its owner's name (CP147 D-03)", () => {
  const { root, incoming, components } = freshSandbox();
  try {
    mkdirSync(join(components, "mcps"), { recursive: true });
    writeFileSync(join(components, "mcps", "apple-mcp.md"), stubFor("apple-mcp", "https://github.com/aaronroef/apple-mcp"));
    mkdirSync(join(incoming, "a"), { recursive: true });
    // The same name from another repository is another product: it enters as someone-else-apple-mcp.
    writeFileSync(join(incoming, "apple-mcp.md"), stubFor("apple-mcp", "https://github.com/Someone-Else/apple-mcp"));
    // The listed repository under the same name again adds nothing.
    writeFileSync(join(incoming, "a", "apple-mcp.md"), stubFor("apple-mcp", "https://github.com/aaronroef/apple-mcp"));
    const res = promote(incoming, components, { dryRun: false, log: silent });
    assert.deepEqual(res.promoted.map((p) => p.key), ["someone-else-apple-mcp|mcps"]);
    assert.equal(res.skipped.length, 1);
    const written = readFileSync(join(components, "mcps", "someone-else-apple-mcp.md"), "utf8");
    assert.equal(parseFrontmatter(written).name, "someone-else-apple-mcp", "the file and its name agree");
    assert.ok(readFileSync(join(components, "mcps", "apple-mcp.md"), "utf8").includes("aaronroef/apple-mcp"), "the first product is untouched");
  } finally { rmSync(root, { recursive: true, force: true }); }
});

test("integration: promoteAll (the bulk path) adds no second row for a repository already listed", () => {
  const root = mkdtempSync(join(tmpdir(), "armory-it-"));
  try {
    const components = join(root, "components");
    const incoming = join(root, "incoming");
    mkdirSync(join(components, "mcps"), { recursive: true });
    mkdirSync(join(incoming, "pulsemcp-full"), { recursive: true });
    const held = join(components, "mcps", "aaronroef-apple.md");
    writeFileSync(held, stubFor("aaronroef-apple", "https://github.com/aaronroef/apple-mcp"));
    // Another name for the same repository (the names normalize apart), and a richer description.
    const stub = stubFor("apple-mcp", "https://github.com/aaronroef/apple-mcp").replace("A real-shaped", "A longer, richer, real-shaped");
    writeFileSync(join(incoming, "pulsemcp-full", "apple-mcp.md"), stub);
    writeFileSync(join(incoming, "pulsemcp-full", "apple-music-mcp.md"), stubFor("apple-music-mcp", "https://github.com/someone-else/apple-mcp"));
    const before = readFileSync(held, "utf8");
    const { stats } = promoteAll(incoming, components, ["pulsemcp-full"], { dryRun: false, log: silent });
    assert.equal(stats.sameRepository, 1, "the second name for the repository is counted as a duplicate");
    assert.equal(stats.netNew, 1, "the other repository still enters");
    assert.ok(!existsSync(join(components, "mcps", "apple-mcp.md")), "no second row");
    assert.ok(existsSync(join(components, "mcps", "apple-music-mcp.md")));
    assert.equal(readFileSync(held, "utf8"), before, "the row that holds the repository is untouched");
  } finally { rmSync(root, { recursive: true, force: true }); }
});

// ── a repeated tag must not count twice when related rows are picked ─────────
test("integration: crawl-exptrack writes each tag once, so enrichRelated links the closest rows", () => {
  const root = realpathSync(mkdtempSync(join(tmpdir(), "armory-it-")));
  try {
    // The crawler writes beside its own folder, so a copy keeps the real incoming/ untouched.
    mkdirSync(join(root, "ingest"));
    for (const f of ["crawl-exptrack.mjs", "crawl.mjs", "catalog.mjs"]) {
      copyFileSync(new URL(`./${f}`, import.meta.url), join(root, "ingest", f));
    }
    execFileSync(process.execPath, [join(root, "ingest", "crawl-exptrack.mjs"), "--apply"]);
    const components = join(root, "components");
    const res = promote(join(root, "incoming", "exptrack"), components, { dryRun: false, log: silent });
    assert.equal(res.invalid.length, 0);
    for (const { dest } of res.promoted) {
      const { tags } = parseFrontmatter(readFileSync(dest, "utf8"));
      assert.equal(new Set(tags).size, tags.length, `${dest} repeats a tag`);
    }
    enrichRelated(components, { types: ["observability"], apply: true, log: silent });
    const keepsake = parseFrontmatter(readFileSync(join(components, "observability", "keepsake.md"), "utf8"));
    assert.deepEqual(keepsake.related, ["metaflow", "guild-ai"], "metaflow shares six tags, guild-ai five");
  } finally { rmSync(root, { recursive: true, force: true }); }
});

// ── CP166: a harness loads .claude/ and .cursor/rules/ by itself. Catalog files there steered every chat opened here. ──
test("integration: no cataloged component sits where a harness would load it", () => {
  const root = new URL("../", import.meta.url);
  const own = (name) => name.startsWith("armory-") || name.startsWith(".");
  for (const dir of [".claude/rules", ".claude/skills", ".claude/agents", ".claude/commands", ".claude/hooks", ".cursor/rules"]) {
    const at = new URL(dir + "/", root);
    const strangers = existsSync(at) ? readdirSync(at).filter((name) => !own(name)) : [];
    assert.deepEqual(strangers, [], dir);
  }
  const plugin = JSON.parse(readFileSync(new URL(".claude-plugin/plugin.json", root), "utf8"));
  for (const path of plugin.skills) assert.match(path, /armory-/, "the plugin lists only Armory's own skills");
  assert.equal(plugin.commands, undefined);
});

// ── CP166: every tool gets the small set Claude Code gets, never the whole catalog folder ──
test("integration: each tool's plugin file lists Armory's own skills only, and each is on disk", () => {
  const root = new URL("../", import.meta.url);
  const json = (path) => JSON.parse(readFileSync(new URL(path, root), "utf8"));
  const claude = json(".claude-plugin/plugin.json");
  const [entry] = json(".claude-plugin/marketplace.json").plugins;
  const hermes = json(".hermes-plugin/plugin.json");
  const opencode = json("opencode.json");
  const lists = {
    ".claude-plugin/plugin.json": claude.skills,
    // Claude Code scans skills/ as well, unless the entry of a plugin at the marketplace root lists its skills.
    ".claude-plugin/marketplace.json": entry.skills,
    ".codex-plugin/plugin.json": json(".codex-plugin/plugin.json").skills,
    ".hermes-plugin/plugin.json": hermes.skills,
    "opencode.json": opencode.skills?.paths,
  };
  for (const [file, skills] of Object.entries(lists)) {
    assert.ok(Array.isArray(skills), `${file} names each skill, not a whole folder`);
    for (const path of skills) assert.ok(existsSync(new URL(`${path}SKILL.md`, root)), `${file}: ${path} has no SKILL.md on disk`);
    assert.deepEqual([...skills].sort(), [...claude.skills].sort(), `${file} lists the same skills as Claude Code`);
  }
  assert.notEqual(entry.strict, false, "strict: false beside a skills list stops the plugin loading");
  assert.equal(hermes.commands, undefined);
  assert.deepEqual(hermes.agents, claude.agents);
  for (const path of claude.agents) assert.ok(existsSync(new URL(path, root)), `${path} is on disk`);
  // OpenCode's schema allows no unknown key, and a local server needs its type and one command array.
  assert.deepEqual(Object.keys(opencode).sort(), ["$schema", "mcp", "skills"]);
  assert.deepEqual(opencode.mcp.armory, { type: "local", command: ["npx", "-y", "armory-mcp"] });
  assert.equal(json(".gemini/settings.json").context, undefined, "no catalog folder listed for Gemini CLI");
});

// ── CP166: the nightly agent reads the open web with permission checks off, so it runs without the push login ──
test("integration: the nightly agent has no push login, and its edits to existing files are undone", () => {
  const steps = readFileSync(new URL("../.github/workflows/autolab.yml", import.meta.url), "utf8").split(/\n {6}- /);
  const checkout = steps.find((s) => s.startsWith("uses: actions/checkout@"));
  assert.match(checkout, /^ {10}persist-credentials: false$/m, "the checkout does not save the login in the clone");
  const agent = steps.findIndex((s) => s.includes("--dangerously-skip-permissions"));
  assert.ok(agent > 0, "the discovery step is there");
  assert.ok(!steps.slice(0, agent + 1).some((s) => s.includes("secrets.GITHUB_TOKEN")), "no token up to and including the agent's step");
  const push = steps.at(-1);
  assert.match(push, /GH_TOKEN: \$\{\{ secrets\.GITHUB_TOKEN \}\}/, "the commit step gets the login");
  assert.match(push, /git remote set-url origin [^\n]*\$\{GH_TOKEN\}[\s\S]*git pull --rebase[\s\S]*git push/, "and sets it before it pulls and pushes");

  // Run the step after the agent's in a throwaway repository. No GIT_* variable, so a git hook running this never points it here.
  const undo = steps[agent + 1].split("run: |\n")[1];
  const root = mkdtempSync(join(tmpdir(), "armory-it-"));
  const env = Object.fromEntries(Object.entries(process.env).filter(([k]) => !k.startsWith("GIT_")));
  const git = (...args) => execFileSync("git", ["-c", "user.name=t", "-c", "user.email=t@example.com", "-c", "commit.gpgsign=false",
    "-c", "core.hooksPath=/dev/null", ...args], { cwd: root, env, encoding: "utf8" }).trim();
  const put = (name, text) => writeFileSync(join(root, name), text);
  const read = (name) => readFileSync(join(root, name), "utf8");
  try {
    git("init", "-q");
    for (const name of ["committed.mjs", "edited.mjs", "deleted.mjs", "MASTER-TODO.md"]) put(name, "before\n");
    git("add", "-A");
    git("commit", "-q", "-m", "start");
    const sha = git("rev-parse", "HEAD");
    put("committed.mjs", "changed by the agent\n");
    git("commit", "-q", "-a", "-m", "agent");
    put("edited.mjs", "changed by the agent\n");
    rmSync(join(root, "deleted.mjs"));
    put("MASTER-TODO.md", "before\na new item\n");
    put("crawl-new.mjs", "a new adapter\n");
    execFileSync("bash", ["-e", "-c", undo], { cwd: root, env: { ...env, GITHUB_SHA: sha } });
    assert.equal(git("rev-parse", "HEAD"), sha, "the agent's own commit is dropped");
    for (const name of ["committed.mjs", "edited.mjs", "deleted.mjs"]) assert.equal(read(name), "before\n", `${name} is restored`);
    assert.equal(read("MASTER-TODO.md"), "before\na new item\n", "the to-do item is kept");
    assert.equal(read("crawl-new.mjs"), "a new adapter\n", "the new adapter is kept");
  } finally { rmSync(root, { recursive: true, force: true }); }
});
