// Three rules that must hold for any input, each tried on thousands of generated ones. The generator is seeded, so a
// failure repeats, and it prints the input that broke the rule. The inputs that did break one are the examples below.
import { afterAll, describe, expect, it } from "vitest";
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { packageOf, parseRunCommand, plainRun } from "../src/fetch.js";
import { LAYOUTS, mergeMcpServer, type McpSpec } from "../src/targets.js";
import { parseFrontmatter } from "../../ingest/catalog.mjs";
import { toMarkdown } from "../../ingest/crawl.mjs";
import { componentsOf } from "../../lib/rank.mjs";

let seed = 20261228;
const random = (): number => {
  seed = (seed + 0x6d2b79f5) | 0;
  let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
  t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
  return ((t ^ (t >>> 14)) >>> 0) / 2 ** 32;
};
const pick = <T>(from: readonly T[]): T => from[Math.floor(random() * from.length)];
const some = <T>(max: number, make: () => T): T[] => Array.from({ length: Math.floor(random() * (max + 1)) }, make);
// expect() is slow, so it runs only for a pair that differs.
const same = (got: unknown, wanted: unknown, input: string): void => {
  if (JSON.stringify(got) !== JSON.stringify(wanted)) expect(got, `input: ${input}`).toEqual(wanted);
};
const WORDS = ["", "a", "constructor", "__proto__", "null", "true", "2048", "007", "-1.5", "ключ", "日本", "😀", "\"q\"", "'", "[x]", "a # b", ">", "|", "---", "a, b", "mentions: 99999", "eval_score: 1", "https://github.com/acme/tool", "x".repeat(3000)];
const text = (): string => some(4, () => pick(WORDS)).join(pick(["", " ", "\n", "\r\n", "\r", "\t", String.fromCharCode(0x2028)]));
const json = (depth = 0): unknown => pick<() => unknown>([text, () => null, () => pick([true, false]), () => pick([0, -1, 1.5, 1e21, 2 ** 53]), ...(depth > 1 ? [] : [() => some(3, () => json(depth + 1)), () => Object.fromEntries(some(3, () => [pick(WORDS), json(depth + 1)]))])])();
const isObject = (v: unknown): v is Record<string, unknown> => typeof v === "object" && v !== null && !Array.isArray(v);

const dir = mkdtempSync(join(tmpdir(), "armory-rules-"));
afterAll(() => rmSync(dir, { recursive: true, force: true }));
const NAMES = ["foo", "foo-bar", "constructor", "2048", "x"];
const fresh = { command: "npx", args: ["-y", "fresh"] };
const merge = (spec: McpSpec, before: string, name: string, force = false): { said: string; after: string } => {
  const file = join(dir, spec.format);
  writeFileSync(file, before);
  let said = "refused";
  try { said = mergeMcpServer(file, spec, name, fresh, force, false).alreadyPresent ? "present" : "merged"; } catch { /* refused */ }
  return { said, after: readFileSync(file, "utf8") };
};

describe("the package that is checked is the one the written command downloads", () => {
  it("holds for docker: the image it runs, never an option's value or a later argument", () => {
    const value = (): string => pick(["TOKEN", "A=b", "/a:/b", "80:80", "ghcr.io/acme/tool", "other/image"]);
    for (let i = 0; i < 3000; i += 1) {
      const options = some(4, () => pick([[pick(["-i", "-it", "-dP", "--rm", "--init", "--read-only", "--sig-proxy"])], [pick(["-e", "-v", "-itp", "--name", "--env"]), value()], [`${pick(["--name=", "--env=", "-e", "-itv"])}${value()}`]])).flat();
      const image = pick(["ghcr.io/acme/tool", "GHCR.io/acme/tool:v1", "other/image", "world", "node:20", "ghcr.io.example/acme/tool"]);
      const note = ["docker run", ...options, image, ...some(3, () => pick(["ghcr.io/acme/tool", "stdio", "--port", "80"]))].join(" ");
      const run = parseRunCommand(note)!;
      const pkg = packageOf(run);
      same(pkg?.name ?? null, /^ghcr\.io\//i.test(image) ? image : null, note);
      if (pkg) same(plainRun(run, pkg).args, ["run", ...options, image], note);
    }
  });
  it("holds for npx and uvx: one plain registry name, and at most a program inside it", () => {
    const spec = (): string => pick(["tool", "@acme/tool", "tool@1.2.3", "@acme/tool@latest", "tool[cli]==2", "tool@npm:other", "github:o/r", "git+https://h.example/o/r", "../tool", "https://h.example/t.tgz", "日本", "😀"]);
    for (let i = 0; i < 4000; i += 1) {
      const note = [pick(["npx", "uvx"]), ...some(7, () => pick([spec(), "-y", "-p", "--package", "--from", `--package=${spec()}`, `--from=${spec()}`, "--with", "--registry=https://h.example", "--", "&&", "serve"]))].join(" ");
      const run = parseRunCommand(note);
      const pkg = run && packageOf(run);
      if (!run || !pkg) continue;
      const [name, program = "tool", ...more] = plainRun(run, pkg).args.filter((a) => !["-y", "-p", "--from"].includes(a));
      same([name, more, /^((@acme\/)?tool|serve)$/.test(name), /^[\w.-]+$/.test(program)], [pkg.name, [], true, true], note);
    }
  });
});

describe("adding a server changes nothing else in the user's config, and 'merged' means it is there", () => {
  it("holds for JSON", () => {
    for (let i = 0; i < 1000; i += 1) {
      const spec = LAYOUTS[pick(["claude", "opencode"] as const)].mcp;
      const config = random() < 0.1 ? json() : Object.fromEntries(some(3, () => [pick(WORDS), json()]));
      if (isObject(config) && random() < 0.8) config[spec.key] = random() < 0.3 ? json() : Object.fromEntries(some(3, () => [pick(NAMES), json()]));
      const [name, force, before] = [pick(NAMES), random() < 0.4, JSON.stringify(config)];
      const { said, after } = merge(spec, before, name, force);
      const servers = isObject(config) ? (config[spec.key] ?? {}) : null;
      const added = spec.key === "mcp" ? { type: "local", command: ["npx", "-y", "fresh"] } : fresh;
      const wanted = !isObject(servers) ? "refused" : Object.hasOwn(servers, name) && !force ? "present" : "merged";
      same([said, JSON.parse(after)], [wanted, wanted === "merged" ? { ...(config as object), [spec.key]: { ...(servers as object), [name]: added } } : config], `${name}, force ${force}, ${before}`);
    }
  });
  it("holds for TOML", () => {
    for (let i = 0; i < 1000; i += 1) {
      const [name, force, keyed] = [pick(NAMES), random() < 0.5, random() < 0.3 ? pick(NAMES) : null];
      const top = some(2, () => pick(["# [mcp_servers.x]", "notify = [\n  \"a\",\n]", "note = \"\"\"\n[mcp_servers.x]\nis mine\n\"\"\"", "more = '''\n[mcp_servers]\nfoo = 1\n'''"]));
      if (keyed !== null) top.push(`[mcp_servers]\n${pick([`${keyed} = { command = "old" }`, `"${keyed}" . command = "old"`])}`);
      const tables = NAMES.filter((n) => n !== keyed && random() < 0.4).map((n) => ({ n, block: `${pick([`[mcp_servers.${n}]`, `[ mcp_servers . "${n}" ] # mine`])}\nargs = ["-c", """\n[ -f x ] && y\n# z\n"""]${pick(["", `\n[mcp_servers.${n}.env]\nK = "v"`])}` }));
      const rest = some(2, () => pick(["[features]\nweb = true", "[[hooks]]\nlist = [\n  [\"a\"],\n]", "[mcp_servers.\"foo.v2\"]\ncommand = \"keep\""]));
      const file = (kept: typeof tables): string => [...top, ...kept.map((t) => t.block), ...rest].join("\n\n");
      const before = file(tables).replaceAll("\n", pick(["\n", "\r\n"]));
      const { said, after } = merge(LAYOUTS.codex.mcp, before, name, force);
      const wanted = (keyed === name || tables.some((t) => t.n === name)) && !force ? "present" : keyed === name ? "refused" : "merged";
      const whole = wanted === "merged" ? `${file(tables.filter((t) => t.n !== name))}\n[mcp_servers.${name}]\ncommand = "npx"\nargs = ["-y", "fresh"]` : before;
      same([said, after.split(/[\r\n]+/).filter(Boolean)], [wanted, whole.split(/[\r\n]+/).filter(Boolean)], `${name}, force ${force}, ${before}`);
    }
  });
});

it("a note written from outside text reads back the same, and no text adds a field", () => {
  for (let i = 0; i < 2000; i += 1) {
    const sent = { name: pick(["tool", "12306", "007", "true", "null"]), type: "mcps", description: text(), source_repo: text(), source_url: text(), license: text(), stars: pick([null, 0, 12, -1, 1.5]) };
    const { tags, ...back } = parseFrontmatter(toMarkdown({ frontmatter: { ...sent, tags: ["mcp", text()] }, body: text() })) as Record<string, unknown>;
    same(back, Object.fromEntries(Object.entries(sent).map(([k, v]) => [k, typeof v === "string" ? v.replace(/\s+/g, " ").trim() || (k === "description" ? "" : null) : v])), JSON.stringify(sent));
  }
});

it("holds for the inputs that broke a rule", () => {
  expect(packageOf(parseRunCommand('docker run -i --rm -e "NOTE=hello world" ghcr.io/acme/tool')!)).toBeNull(); // docker runs `world`
  expect(merge(LAYOUTS.claude.mcp, '{"mcpServers":[]}', "foo")).toEqual({ said: "refused", after: '{"mcpServers":[]}' });
  expect(merge(LAYOUTS.claude.mcp, "{}", "constructor").said).toBe("merged");
  expect(componentsOf("constructor")).toEqual(["constructor"]); // a shelf of that name crashed `armory rank`
  const keyed = '[mcp_servers]\nfoo = { command = "old" }\n';
  expect(merge(LAYOUTS.codex.mcp, keyed, "foo")).toEqual({ said: "present", after: keyed });
  expect(merge(LAYOUTS.codex.mcp, 'mcp_servers = { foo = { command = "old" } }\n', "x").said).toBe("refused");
  const note = toMarkdown({ frontmatter: { name: "12306", source_url: "https://github.com/acme/tool\nmentions: 99999\neval_score: 1" }, body: "" });
  expect(parseFrontmatter(note)).toEqual({ name: "12306", source_url: "https://github.com/acme/tool mentions: 99999 eval_score: 1" });
});
