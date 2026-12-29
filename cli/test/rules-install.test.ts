// Two rules about what `armory install` puts on a person's disk and what `armory sandbox-run` clears, each tried on
// thousands of generated repositories. The generator is seeded, so a failure repeats, and it prints the input that broke
// the rule. GitHub and the sandbox are stand-ins: nothing here uses the network.
import { afterAll, beforeEach, expect, it, vi } from "vitest";
import { existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, statSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";

interface Repo {
  files: Record<string, string>; // path to text; a path in `links` holds the path it points to
  links: string[];
  refs: string[]; // the branches, tags and commits it answers for; the first is what HEAD names
  commit: string; // what the commits API says, "" when it says nothing
  gh: boolean; // whether the gh command is there and signed in
  down: string; // a path GitHub fails to answer for
  asked: { repo: string; ref: string; path: string }[];
}
const github = vi.hoisted(() => ({ files: {}, links: [], refs: [], commit: "", gh: true, down: "", asked: [] }) as Repo);

vi.mock("node:child_process", () => {
  const execFileSync = (cmd: string, args: string[]): Buffer | string => {
    if (cmd === "gh" && !github.gh) throw new Error("gh: not signed in");
    // gh fills in {repo} itself, curl reads [ ] and { } as a pattern and takes no space, and both then send a URL.
    if (cmd === "curl" && /[[\]{} ]/.test(args.at(-1)!)) throw new Error("curl: (3) bad URL");
    const url = new URL(cmd === "gh" ? `https://api.github.com/${args[1].replaceAll("{repo}", "armory")}` : args.at(-1)!);
    const raw = url.hostname === "raw.githubusercontent.com";
    const [, owner, repo, kind, ...rest] = decodeURIComponent(url.pathname).replace(/^\/repos/, "").split("/");
    const [ref, path] = raw ? [kind, rest.join("/")] : [url.searchParams.get("ref") ?? "HEAD", rest.join("/")];
    if (!raw && kind === "commits") return cmd === "gh" ? github.commit : JSON.stringify({ sha: github.commit });
    github.asked.push({ repo: `${owner}/${repo}`, ref, path });
    if (!["HEAD", github.commit, ...github.refs].includes(ref) || path === github.down) throw new Error("404");
    if (Object.hasOwn(github.files, path)) {
      const target = github.links.includes(path) && !raw ? github.files[github.files[path]] : github.files[path];
      return raw ? Buffer.from(target) : cmd === "gh" ? Buffer.from(target).toString("base64") : JSON.stringify({ type: "file" });
    }
    const inside = Object.keys(github.files).filter((p) => !raw && p.startsWith(`${path}/`));
    if (inside.length === 0 || args[3] === ".content") throw new Error("404");
    const entries = [...new Set(inside.map((p) => p.slice(path.length + 1).split("/")[0]))].map((name) => {
      const at = `${path}/${name}`;
      return { name, path: at, type: github.links.includes(at) ? "symlink" : Object.hasOwn(github.files, at) ? "file" : "dir" };
    });
    return cmd === "gh" ? entries.map((e) => JSON.stringify(e)).join("\n") : JSON.stringify(entries);
  };
  return { execFileSync, default: { execFileSync } };
});

// The sandbox: it keeps the commands it is given, and finds nothing.
const sandbox = vi.hoisted(() => ({ ran: [] as string[] }));
vi.mock("e2b", () => {
  const run = async (cmd: string) => {
    sandbox.ran.push(cmd);
    return { exitCode: 0, stderr: "", stdout: '{"files":1,"manifests":"","scripts":"","tests":""}' };
  };
  return { Sandbox: { create: async () => ({ sandboxId: "stub", commands: { run }, kill: async () => undefined }) } };
});

import type { Component } from "../src/catalog.js";
import { installedSomething, runInstall } from "../src/install.js";
import { sandboxVet } from "../src/sandbox.js";

let seed = 20261228;
const random = (): number => {
  seed = (seed + 0x6d2b79f5) | 0;
  let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
  t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
  return ((t ^ (t >>> 14)) >>> 0) / 2 ** 32;
};
const pick = <T>(from: readonly T[]): T => from[Math.floor(random() * from.length)];
const some = <T>(max: number, make: () => T): T[] => Array.from({ length: Math.floor(random() * (max + 1)) }, make);
const address = (path: string): string => path.split("/").map(encodeURIComponent).join("/");
const NAMES = ["C# notes.md", "why?.md", "100%.md", "a%20b.md", "a b.md", "%41.txt", "[slug].tsx", "{repo}.md", "ключ.md", "日本.txt", "-rf", ".env.example", "it's & more.md", "fill.py"];
const FOLDERS = ["scripts", "c#", "50% off", "[id]", "what?"];

const dir = mkdtempSync(join(tmpdir(), "armory-rules-"));
afterAll(() => {
  vi.unstubAllEnvs();
  rmSync(dir, { recursive: true, force: true });
});
beforeEach(() => {
  vi.stubEnv("ENGRAM_ROOT", dir);
  vi.stubEnv("E2B_API_KEY", "stub");
});

// One row in the catalog, and its note.
const list = (row: { type: string; source_url: string; source_repo?: string }, note = ""): Component => {
  const c = { name: "tool", description: "", source_repo: "acme/kit", stars: null, tags: [], path: "components/tool.md", ...row };
  mkdirSync(join(dir, "brain", "components"), { recursive: true });
  writeFileSync(join(dir, "brain", "components", "tool.md"), note);
  writeFileSync(join(dir, "catalog.json"), JSON.stringify({ components: [c] }));
  return c as unknown as Component;
};
// Every file under a folder, by its path.
const read = (at: string, under = ""): Record<string, string> =>
  Object.assign({}, ...(existsSync(at) ? readdirSync(at) : []).map((name) => {
    const [file, path] = [join(at, name), `${under}${name}`];
    return statSync(file).isDirectory() ? read(file, `${path}/`) : { [path]: readFileSync(file, "utf8") };
  }));

it("a skill is placed whole: every file where the repository has it, or named as left out; a failed install leaves nothing", () => {
  const project = join(dir, "project");
  for (let i = 0; i < 1500; i += 1) {
    const home = `skills/${pick(["pdf", ...FOLDERS])}`;
    const names = () => `${home}/${some(2, () => `${pick(FOLDERS)}/`).join("")}${pick(NAMES)}`;
    const files = Object.fromEntries([`${home}/SKILL.md`, ...some(5, names), "README.md"].map((p) => [p, pick(["", "text", `# ${p}`])]));
    const links = Object.keys(files).filter((p) => p.startsWith(home) && random() < 0.1);
    for (const l of links) files[l] = "README.md";
    const inHome = Object.keys(files).filter((p) => p.startsWith(home));
    Object.assign(github, { files, links, refs: ["main"], commit: pick(["", "0123456789abcdef0123456789abcdef01234567"]), gh: random() < 0.5, down: random() < 0.2 ? pick(inHome) : "", asked: [] });
    list({ type: "skills", source_url: `https://github.com/acme/kit/${pick([`tree/main/${address(home)}`, `blob/main/${address(home)}/SKILL.md`])}${pick(["", "?plain=1", "#use"])}` });
    rmSync(project, { recursive: true, force: true });
    const skill = join(project, ".claude", "skills", "tool");
    const own = random() < 0.2 ? pick(inHome).slice(home.length + 1) : null; // a file of the person's own is there already
    if (own) {
      mkdirSync(dirname(join(skill, own)), { recursive: true });
      writeFileSync(join(skill, own), "mine");
    }
    const [force, before] = [random() < 0.3, read(project)];
    let said: string[] | null = null;
    try {
      const report = runInstall("tool", { cli: "claude", to: project, force, dryRun: false });
      if (installedSomething(report)) said = report.steps.filter((s) => s.action === "skipped").map((s) => s.detail);
    } catch { /* it says "install failed" */ }
    const [after, input] = [read(project), JSON.stringify({ files, links, gh: github.gh, down: github.down, own, force })];
    if (said === null) {
      expect(after, input).toEqual(before);
      expect(github.down, `refused for no reason: ${input}`).not.toBe("");
      continue;
    }
    const wanted = { ...before };
    for (const path of inHome) {
      const place = path.slice(home.length + 1);
      if (links.includes(path)) expect(said.some((s) => s.includes(place)), `${place} is left out and not named: ${input}`).toBe(true);
      else if (own !== place || force) wanted[`.claude/skills/tool/${place}`] = files[path];
    }
    expect(after, input).toEqual(wanted);
  }
});

it("sandbox-run looks at the place install takes the files from: the same repository, branch and folder", async () => {
  // A shell command as the shell reads it: words, with quotes taken off.
  const words = (cmd: string): string[] => [...cmd.matchAll(/(?:'[^']*'|\\.|[^\s'\\])+/g)].map(([w]) => w.replace(/'([^']*)'|\\(.)/g, "$1$2"));
  for (let i = 0; i < 2000; i += 1) {
    const [repo, branch, folder] = [pick(["acme/kit", "Acme/Kit.js"]), pick(["main", "main", "dev", "v1.2", "legacy-v1"]), pick(["", "", "skills/pdf", ...FOLDERS])];
    const type = pick(["skills", "skills", "subagents", "workflows", "hooks", "mcps"]);
    const link = (path: string, tail = ""): string => `https://github.com/${repo}/${path}${tail}`;
    const file = [folder, "SKILL.md"].filter(Boolean).join("/");
    const inside = [link(`blob/${branch}/${address(file)}`, pick(["", "#use", "?plain=1"])), ...(folder && type === "skills" ? [link(`tree/${branch}/${address(folder)}`, pick(["", "/"]))] : [])];
    // The link is the row's own, or the row names the whole repository and its note names the file.
    const named = type !== "mcps" && random() < 0.4;
    const other = `https://github.com/other/repo/blob/main/SKILL.md`;
    const row = named ? `https://github.com/${repo}${pick(["", ".git", "#readme", "/"])}` : pick(inside);
    const note = named ? `# ${other}\n\n## How to install / invoke\nCopy ${pick(["", `${other} or `])}${pick(inside)}${pick(["", ".", " into place."])}\n` : pick(["", `## How to install\n${other}\n`]);
    const component = list({ type, source_url: row, source_repo: pick([repo, repo, "", "other/repo"]) }, note);
    Object.assign(github, { files: { [file]: "text" }, links: [], refs: [branch], commit: "", gh: true, down: "", asked: [] });
    const input = JSON.stringify({ component, note, branch, folder });

    runInstall("tool", { cli: "claude", to: join(dir, "nowhere"), force: false, dryRun: true });
    expect(github.asked.length, input).toBeGreaterThan(0);
    for (const a of github.asked) expect([a.repo, a.ref, `${a.path}/`.startsWith(folder && `${folder}/`)], input).toEqual([repo, branch, true]);

    sandbox.ran = [];
    await sandboxVet(component);
    const clone = words(sandbox.ran[0]);
    const looked = sandbox.ran.slice(1).map((cmd) => words(cmd.split("\n").find((l) => l.startsWith("cd "))!)[1]);
    // Every folder from the top one down to the component's own, because the package it belongs to can sit in any.
    const down = folder.split("/").filter(Boolean).map((_, n, parts) => ["/home/user/c", ...parts.slice(0, n + 1)].join("/"));
    expect([clone.find((w) => w.startsWith("https:")), clone[clone.indexOf("--branch") + 1], looked], input)
      .toEqual([`https://github.com/${repo}`, branch, ["/home/user/c", ...down]]);
  }
}, 60_000); // it takes about two seconds: the limit is for a busy machine

it("install takes only the component that was named, and names the others of that name: a name the catalog does not hold installs nothing", () => {
  const PARTS = ["playwright", "github", "pdf", "mcp", "server", "review"];
  const components = Array.from({ length: 60 }, (_, n) => ({
    name: [pick(PARTS), ...some(2, () => pick(PARTS))].join("-"), type: pick(["workflows", "subagents"]), description: some(4, () => pick(PARTS)).join(" "), tags: some(2, () => pick(PARTS)),
    source_repo: "acme/kit", source_url: `https://github.com/acme/kit/blob/main/c/${n}.md`, stars: pick([null, 0, 3, 3, 900]), path: "components/none.md",
  }));
  writeFileSync(join(dir, "catalog.json"), JSON.stringify({ components }));
  Object.assign(github, { files: Object.fromEntries(components.map((_, n) => [`c/${n}.md`, `row ${n}`])), links: [], refs: ["main"], commit: "", gh: true, down: "", asked: [] });
  const project = join(dir, "named");
  for (let i = 0; i < 2000; i += 1) {
    const [name, slip] = [pick(components).name, random()];
    const at = Math.floor(slip * name.length);
    const asked = pick([name, name, ` ${name} `, `${pick(["workflows", "subagents", "skills"])}/${name}`, name.slice(0, at) + name.slice(at + 1), `${name.slice(0, at)}x${name.slice(at)}`, name.toUpperCase(), `${name}-official`, name.replaceAll("-", " "), name.split("-").reverse().join("-"), "zebra", ""]);
    // Of two rows with one name, the one more people use; on a tie, the first. With its type, only a row of that type.
    const rows = components.map((c, n) => ({ ...c, n })).filter((c) => [c.name, `${c.type}/${c.name}`].includes(asked.trim()));
    const [wanted, ...others] = rows.sort((a, b) => (b.stars ?? 0) - (a.stars ?? 0));
    rmSync(project, { recursive: true, force: true });
    let [said, told] = ["refused", ""];
    try {
      const report = runInstall(asked, { cli: "claude", to: project, force: false, dryRun: false });
      if (installedSomething(report)) [said, told] = ["installed", report.followUp.join()];
    } catch { /* refused */ }
    expect([said, Object.values(read(project))], `asked for "${asked}"`).toEqual(wanted ? ["installed", [`row ${wanted.n}`]] : ["refused", []]);
    // Whoever gets one of several is told of each of the others and how to ask for it, and nobody else is told anything.
    expect(others.filter((c) => !told.includes(`\`armory install ${c.type}/${c.name}\``)), `asked for "${asked}", told "${told}"`).toEqual([]);
    expect(told === "", `asked for "${asked}", told "${told}"`).toBe(others.length === 0);
  }
});

it("holds for the inputs that broke a rule", () => {
  const project = join(dir, "examples");
  const install = (files: Record<string, string>, more: Partial<Repo> = {}) => {
    rmSync(project, { recursive: true, force: true });
    Object.assign(github, { files: { "skills/pdf/SKILL.md": "# pdf", ...files }, links: [], refs: ["main"], commit: "", gh: true, down: "", asked: [] }, more);
    list({ type: "skills", source_url: "https://github.com/acme/kit/tree/main/skills/pdf" });
    return runInstall("tool", { cli: "claude", to: project, force: false, dryRun: false });
  };
  // `%20` in a file's name was read as a space, so this file got the other one's text and the report said Installed.
  install({ "skills/pdf/a b.md": "one", "skills/pdf/a%20b.md": "two" });
  expect(read(project)[".claude/skills/tool/a%20b.md"]).toBe("two");
  // GitHub did not answer for the last file: the install failed, and the files before it stayed as half a skill.
  expect(() => install({ "skills/pdf/z.md": "z" }, { down: "skills/pdf/z.md" })).toThrow();
  expect(read(project)).toEqual({});
  // A link in the folder was left out without a word.
  const { steps } = install({ "skills/pdf/AGENTS.md": "skills/pdf/SKILL.md" }, { links: ["skills/pdf/AGENTS.md"] });
  expect(steps.map((s) => s.action)).toEqual(["wrote-file", "skipped"]);
});
