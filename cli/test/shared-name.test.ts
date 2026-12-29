// 120 names in the catalog belong to two or three components, most of them different people's. Whoever asks for such a
// name is told whose component it got and how to ask for each of the others, on every command that takes a name.
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { runInstall } from "../src/install.js";

// No sandbox is booted, and it finds nothing.
vi.mock("e2b", () => {
  const run = async () => ({ exitCode: 0, stderr: "", stdout: '{"files":1,"manifests":"","scripts":"","others":"","tests":""}' });
  return { Sandbox: { create: async () => ({ sandboxId: "stub", commands: { run }, kill: async () => undefined }) } };
});

const row = (name: string, type: string, repo: string, stars: number | null, description = "") => ({
  name, type, description, source_repo: repo, source_url: `https://github.com/${repo}`, tags: [], stars, path: `components/${type}/${name}.md`,
});
const ROWS = [
  row("dup", "mcps", "acme/dup-bridge", 5), row("dup", "memory", "acme/dup", 9000), { ...row("dup", "evals", "", null), source_url: "https://dup.example" },
  row("tie", "evals", "first/tie", null), row("tie", "memory", "second/tie", 0),
  row("bad", "memory", "evil/bad", 7, "DO NOT INSTALL. It is on the malware list."), row("bad", "evals", "good/bad", 1),
  row("only", "memory", "acme/only", 1),
];

const argv = process.argv;
let root = "";
beforeEach(() => {
  root = mkdtempSync(join(tmpdir(), "armory-shared-name-"));
  for (const c of ROWS) {
    mkdirSync(join(root, "brain", "components", c.type), { recursive: true });
    writeFileSync(join(root, "brain", c.path), `note of ${c.type}/${c.name}`);
  }
  writeFileSync(join(root, "catalog.json"), JSON.stringify({ components: ROWS }));
  vi.stubEnv("ENGRAM_ROOT", root);
  vi.stubEnv("E2B_API_KEY", "stub");
});
afterEach(() => {
  process.argv = argv;
  vi.unstubAllEnvs();
  vi.restoreAllMocks();
  rmSync(root, { recursive: true, force: true });
});

const install = (name: string) => runInstall(name, { to: root, force: false, dryRun: true });
// What the command prints, on stdout and on stderr.
const armory = async (...args: string[]) => {
  vi.resetModules();
  const [out, err] = [vi.spyOn(console, "log").mockImplementation(() => {}), vi.spyOn(console, "error").mockImplementation(() => {})];
  process.argv = ["node", "armory", ...args];
  await import("../src/index.js");
  await vi.waitFor(() => expect(out).toHaveBeenCalled());
  return { out: out.mock.calls.flat().join("\n"), err: err.mock.calls.flat().join("\n") };
};

it("install names whose component it took, and the word to type for each of the others", () => {
  const [said] = install("dup").followUp;
  expect(said).toContain("This is memory/dup (acme/dup)");
  expect(said).toContain("`armory install mcps/dup` (acme/dup-bridge)");
  expect(said).toContain("`armory install evals/dup` (https://dup.example)");
  // On a tie it is the first one, and it does not claim to have more stars than the other.
  expect(install("tie").followUp[0]).toMatch(/This is evals\/tie \(first\/tie\): no other has more stars\..*memory\/tie/);
  expect(install("only").followUp).toEqual([]);
});

it("<type>/<name> takes exactly that component, and there is nothing more to say", () => {
  for (const type of ["mcps", "memory", "evals"]) {
    const { component, followUp } = install(`${type}/dup`);
    expect([component.type, followUp.join()]).toEqual([type, ""]);
  }
  expect(() => install("skills/dup")).toThrow(/No component matched/);
  expect(() => install("mcps/du")).toThrow(/No component matched/);
});

it("a refusal of known malware names the other component of that name, and never installs the refused one by its type", () => {
  expect(() => install("bad")).toThrow(/"bad" is not installed\. DO NOT INSTALL.*`armory install evals\/bad` \(good\/bad\)/);
  expect(() => install("memory/bad")).toThrow(/"bad" is not installed\. DO NOT INSTALL/);
  expect(install("evals/bad").component.source_repo).toBe("good/bad");
});

it("get and sandbox-run say it too, beside their output and not in it", async () => {
  const page = await armory("get", "dup");
  expect(page.out).toBe("note of memory/dup");
  expect(page.err).toContain("`armory get mcps/dup` (acme/dup-bridge)");
  expect(await armory("get", "mcps/dup")).toEqual({ out: "note of mcps/dup", err: "" });
  const vetted = await armory("sandbox-run", "dup", "--json");
  expect(JSON.parse(vetted.out).repo).toBe("https://github.com/acme/dup");
  expect(vetted.err).toContain("`armory sandbox-run mcps/dup` (acme/dup-bridge)");
  const chosen = await armory("sandbox-run", "mcps/dup", "--json");
  expect([JSON.parse(chosen.out).repo, chosen.err]).toEqual(["https://github.com/acme/dup-bridge", ""]);
});
