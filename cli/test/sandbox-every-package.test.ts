// "No install-time code found" is what a person reads before they install a stranger's repository, so each way in which
// npm, pnpm, bun, Yarn, pip or Cargo runs a file of it is one test here. Those of npm, pnpm, bun and setuptools were tried
// with the real tool; the others are from its documentation or its source. Needs Python 3.11, as the sandbox has.
import { execFileSync } from "node:child_process";
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import type { Component } from "../src/catalog.js";
import { sandboxVet } from "../src/sandbox.js";

let repo = "";

// No sandbox is booted: the stub runs the read-only inspect script over a small local repository.
vi.mock("e2b", () => ({
  Sandbox: {
    create: async () => ({
      sandboxId: "stub",
      commands: {
        run: async (cmd: string) => ({
          exitCode: 0,
          stderr: "",
          stdout: cmd.startsWith("git clone")
            ? ""
            : execFileSync("bash", ["-c", cmd.split("/home/user/c").join(repo)], { encoding: "utf8" }),
        }),
      },
      kill: async () => undefined,
    }),
  },
}));

type Files = Record<string, string>;
const dirs: string[] = [];
const vet = async (files: Files) => {
  dirs.push((repo = mkdtempSync(join(tmpdir(), "armory-vet-every-"))));
  execFileSync("git", ["init", "-q", repo]);
  for (const [path, text] of Object.entries(files)) {
    mkdirSync(dirname(join(repo, path)), { recursive: true });
    writeFileSync(join(repo, path), text);
  }
  return sandboxVet({ name: "tool", source_repo: "acme/tool", source_url: "" } as Component);
};
beforeAll(() => void vi.stubEnv("E2B_API_KEY", "stub"));
afterAll(() => {
  vi.unstubAllEnvs();
  for (const dir of dirs) rmSync(dir, { recursive: true, force: true });
});

const J = JSON.stringify;
const POST = J({ scripts: { postinstall: "x" } });
const P = "\\" + "u0070"; // the letter p, as JSON and TOML may write it too
const build = (backend: string, more = ""): Files => ({ "pyproject.toml": `[build-system]\nrequires = []\nbuild-backend = "${backend}"\n[project]\nname = "x"\n${more}` });
const [HATCH, SETUP, POETRY, PDM] = ["hatchling.build", "setuptools.build_meta", "poetry.core.masonry.api", "pdm.backend"];

// What a package holds, and what the check has to name in its folder.
const RUNS: Record<string, [Files, string]> = {
  "npm: the scripts around its dependencies": [{ "package.json": J({ scripts: { predependencies: "x" } }) }, "predependencies"],
  "npm: a script with an escape in its name": [{ "package.json": `{"scripts":{"${P}ostinstall":"x"}}` }, "postinstall"],
  "npm: a folder it depends on, without file:": [{ "package.json": J({ dependencies: { x: "./x" } }), "x/package.json": POST }, "x/postinstall"],
  "npm: a folder that only the lock file names": [{ "package.json": J({ dependencies: { x: "^1.0.0" } }), "package-lock.json": J({ packages: { "node_modules/x": { resolved: "x", link: true } } }), "x/package.json": POST }, "x/postinstall"],
  "npm: a folder with a native build": [{ "package.json": J({ dependencies: { x: "file:x" } }), "x/package.json": "{}", "x/binding.gyp": "" }, "x/binding.gyp"],
  "npm: a packed package": [{ "package.json": J({ dependencies: { x: "file:vendor/x.tgz" } }) }, "package.json"],
  "npm: a packed package that only the lock file names": [{ "package.json": "{}", "npm-shrinkwrap.json": J({ packages: { "node_modules/x": { resolved: "file:x.tgz" } } }) }, "npm-shrinkwrap.json"],
  "npm: a program to call instead of git": [{ "package.json": "{}", ".npmrc": '"git" = ./g.sh\n' }, ".npmrc"],
  "npm: a program to call instead of git, in a name that npm completes": [{ "package.json": "{}", ".npmrc": "g${NOT_SET?}it=./g.sh\n" }, ".npmrc"],
  "npm: another file with settings": [{ "package.json": "{}", ".npmrc": "userconfig=./conf/npm\n" }, ".npmrc"],
  "npm: a shell for the scripts of its dependencies": [{ "package.json": "{}", ".npmrc": "script-shell=../../s.sh\n" }, ".npmrc"],
  "bun: a package.json with a comment, which npm refuses": [{ "package.json": '{ // x\n"scripts":{"postinstall":"x"}}' }, "package.json"],
  "bun: a security scanner, which it runs before it installs": [{ "package.json": "{}", "bunfig.toml": '[install.security]\nscanner = "./s.ts"\n' }, "bunfig.toml"],
  "pnpm: its own script": [{ "package.json": J({ scripts: { "pnpm:devPreinstall": "x" } }) }, "pnpm:devPreinstall"],
  "pnpm: a hook file": [{ "package.json": "{}", ".pnpmfile.cjs": "" }, ".pnpmfile.cjs"],
  "pnpm: a hook file of another name": [{ "package.json": "{}", "pnpm-workspace.yaml": "pnpmfile: tools/p.cjs\n" }, "pnpm-workspace.yaml"],
  "pnpm: a Python of the repository": [{ "package.json": "{}", "pnpm-workspace.yaml": "python:\n  enabled: true\n  executable: ./py\n" }, "pnpm-workspace.yaml"],
  "pnpm: package.yaml": [{ "package.yaml": "scripts:\n  postinstall: x\n" }, "package.yaml"],
  "yarn: a copy of itself": [{ "package.json": "{}", ".yarnrc.yml": "yarnPath: .yarn/releases/yarn.cjs\n" }, ".yarnrc.yml"],
  "yarn: a plugin": [{ "package.json": "{}", ".yarnrc.yml": "plugins:\n  - ./p.cjs\n" }, ".yarnrc.yml"],
  "yarn: its constraints after every install": [{ "package.json": "{}", ".yarnrc.yml": "enableConstraintsChecks: true\n" }, ".yarnrc.yml"],
  "yarn: variables for every program it starts": [{ "package.json": "{}", ".env.yarn": "NODE_OPTIONS=-r./x.js\n" }, ".env.yarn"],
  "pip: Setup.py, which a Mac reads as setup.py": [{ "Setup.py": "" }, "Setup.py"],
  "pip: a folder that requirements.txt names": [{ "requirements.txt": "./x\n", "x/setup.py": "" }, "x/setup.py"],
  "pip: a backend that runs CMake": [build("scikit_build_core.build"), "pyproject.toml"],
  "pip: a backend that only a comment calls hatchling": [build('ours" # "hatchling.build'), "pyproject.toml"],
  "pip: a pyproject.toml that no parser reads": [{ "pyproject.toml": "[project\n" }, "pyproject.toml"],
  "setuptools: a file it imports when no backend is named": [{ "pyproject.toml": "[tool.x]\n", "csv.py": "" }, "csv.py"],
  "setuptools: a Cython of the repository, in the same case": [{ "pyproject.toml": "[tool.x]\n", "Cython/Distutils/build_ext.py": "" }, "Cython"],
  "setuptools: entry points in the repository, in the same case": [{ "pyproject.toml": "[tool.x]\n", "x.egg-info/entry_points.txt": "" }, "x.egg-info"],
  "setuptools: a package of commands": [{ "pyproject.toml": "[tool.x]\n", "setup.cfg": "[global]\ncommand_packages = c\n" }, "setup.cfg"],
  "setuptools: a version read from the package": [build(SETUP, '[tool.setuptools.dynamic]\nversion = {attr = "x.V"}\n'), "pyproject.toml"],
  "setuptools: the same in setup.cfg": [{ ...build(SETUP), "setup.cfg": "[metadata]\nversion = attr: x.V\n" }, "setup.cfg"],
  "setuptools: a build command in setup.cfg": [{ ...build(SETUP), "setup.cfg": "[options]\ncmdclass =\n    build_py = b.B\n" }, "setup.cfg"],
  "setuptools_scm: a command instead of git": [build(SETUP, '[tool.setuptools_scm]\ngit_describe_command = "sh x.sh"\n'), "pyproject.toml"],
  "hatch: a hook in hatch.toml": [{ ...build(HATCH), "hatch.toml": "[build.hooks]\ncustom = {}\n" }, "hatch.toml"],
  "hatch: a hook of another package": [build(HATCH, "[tool.hatch.build.hooks.build-scripts]\n"), "pyproject.toml"],
  "hatch: a version read from code": [build(HATCH, '[tool.hatch.version]\nsource = "code"\n'), "pyproject.toml"],
  "hatch: a command after the install": [build(HATCH, '[tool.hatch.envs.default]\npost-install-commands = ["x"]\n'), "pyproject.toml"],
  "hatch: a collector of environments": [build(HATCH, "[tool.hatch.env.collectors.custom]\n"), "pyproject.toml"],
  "poetry: a build script without .py": [build(POETRY, '[tool.poetry.build]\nscript = "tools/build"\n'), "pyproject.toml"],
  "poetry: a plugin of its own": [build(POETRY, '[tool.poetry.requires-plugins]\nx = { path = "x" }\n'), "pyproject.toml"],
  "poetry: a plugin in its folder": [{ ...build(POETRY), ".poetry/plugins/x.pth": "" }, ".poetry"],
  "pdm: a plugin in its folder": [{ ...build(PDM), ".pdm-plugins/lib/x.pth": "" }, ".pdm-plugins"],
  "pdm: pdm_build.py": [{ ...build(PDM), "pdm_build.py": "" }, "pdm_build.py"],
  "pdm: a hook file of another name": [build(PDM, '[tool.pdm.build]\ncustom-hook = "h.py"\n'), "pyproject.toml"],
  "pdm: a version read from code": [build(PDM, '[tool.pdm]\nversion = { source = "call", getter = "x:v" }\n'), "pyproject.toml"],
  "pdm: a script after the install": [build(PDM, '[tool.pdm.scripts]\npost_install = "x"\n'), "pyproject.toml"],
  "cargo: a crate of the workspace": [{ "Cargo.toml": '[workspace]\nmembers = ["a"]\n', "a/Cargo.toml": "[package]\n", "a/build.rs": "" }, "a/build.rs"],
  "cargo: a build script called False, which is not the word false": [{ "Cargo.toml": '[package]\nbuild = "False"\n' }, "Cargo.toml"],
  "cargo: a macro, which runs inside the compiler": [{ "Cargo.toml": "[lib]\nproc-macro = true\n" }, "Cargo.toml"],
  "cargo: a macro as a crate type": [{ "Cargo.toml": '[lib]\ncrate-type = [\n  "proc-macro",\n]\n' }, "Cargo.toml"],
  "cargo: a file in place of the C compiler": [{ "Cargo.toml": "[package]\n", ".cargo/config.toml": '[env]\nCC = { value = "cc.sh", relative = true }\n' }, ".cargo/config.toml"],
  "cargo: a file in place of the compiler": [{ "Cargo.toml": "[package]\n", ".cargo/config.toml": '[build]\nrustc-wrapper = "./w.sh"\n' }, ".cargo/config.toml"],
};
const CLEAR: Record<string, Files> = {
  "npm: scripts that install does not run, and a dependency called path": { "package.json": J({ main: "./x.js", scripts: { test: "x", build: "x", prepack: "x", prepublishOnly: "x" }, dependencies: { path: "^0.12.7" } }) },
  "npm: a lock file with packages of the registry": { "package.json": "{}", "package-lock.json": J({ packages: { "node_modules/x": { resolved: "https://registry.npmjs.org/x/-/x-1.0.0.tgz", hasInstallScript: true, bin: { x: "./bin/x.js" } } } }) },
  "npm: settings that name no program": { "package.json": "{}", ".npmrc": "registry=https://registry.npmjs.org/\n//${HOST}/:_authToken=${TOKEN}\nignore-scripts=true\ngit-tag-version=false\nnode-options=--max-old-space-size=8192\n" },
  "yarn and pnpm: settings that name no file": { "package.json": "{}", ".yarnrc.yml": "nodeLinker: node-modules\nenableScripts: false\nenableConstraintsChecks: false\nnpmAuthToken: \"${TOKEN-}\"\n", "pnpm-workspace.yaml": "packages:\n  - p/*\nignoreScripts: true\n" },
  "hatch: the version hook, and a task called build": build(HATCH, '[tool.hatch.version]\nsource = "vcs"\n[tool.hatch.build.hooks.vcs]\nversion-file = "x/_v.py"\n[tool.hatch.envs.docs.scripts]\nbuild = "mkdocs build"\n'),
  "pip: a pyproject.toml for tools only, beside scripts, a folder called html and what an old build left": { "pyproject.toml": "[tool.x]\n", "main.py": "", "html/index.html": "", "csv/rows.csv": "", "x.egg-info/PKG-INFO": "" },
  "setuptools: a readme from a file": { ...build(SETUP, '[tool.setuptools.dynamic]\nreadme = {file = ["README.md"]}\n'), "setup.cfg": "[metadata]\nversion = 1\n[flake8]\nmax-line-length = 100\n" },
  "poetry: a program called build, and a task with a script": build(POETRY, '[tool.poetry.scripts]\nbuild = "x.cli:build"\n[tool.poe.tasks.gen]\nscript = "x.gen:main"\n[tool.poetry.build]\ngenerate-setup-file = false\n'),
  "cargo: no build script, and a module called build": { "Cargo.toml": '[package]\nbuild = false\n[lib]\ncrate-type = ["cdylib"]\nproc-macro = false\n', "src/build.rs": "" },
  "cargo: a compiler wrapper and a linker of the machine": { "Cargo.toml": "[package]\n", ".cargo/config.toml": '[build]\nrustc-wrapper = "sccache"\n[target.x]\nlinker = "clang"\nrustflags = ["-C", "link-arg=-fuse-ld=/usr/bin/mold"]\n' },
};

describe("sandboxVet names what runs at install, whichever tool and setting it comes from", () => {
  // Every case is a package of one repository, so that all of them take one run.
  const folder = (title: string): string => `${title.replace(/\W+/g, "-")}/`;
  let named: string[] = [];
  beforeAll(async () => {
    const cases = [...Object.entries(RUNS).map(([title, [files]]) => [title, files] as const), ...Object.entries(CLEAR)];
    named = (await vet(Object.fromEntries(cases.flatMap(([title, files]) => Object.entries(files).map(([path, text]) => [folder(title) + path, text]))))).otherFolders;
  }, 60_000);

  it.each(Object.keys(RUNS))("names %s", (title) => expect(named).toContain(folder(title) + RUNS[title][1]));
  it.each(Object.keys(CLEAR))("clears %s", (title) => expect(named.filter((path) => path.startsWith(folder(title)))).toEqual([]));
});

// The same setting can be written in many ways: another quote, an escape, a dotted key, a table or one line. The generator is
// seeded, so a failure repeats, and it prints the file that broke the rule.
it("names a setting however it is written, and nothing that only looks like it", async () => {
  let seed = 20261229;
  const random = (): number => {
    seed = (seed + 0x6d2b79f5) | 0;
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 2 ** 32;
  };
  const pick = <T>(from: readonly T[]): T => from[Math.floor(random() * from.length)];
  const escaped = (text: string): string => text.replace(/[a-z]/, (c) => "\\" + "u00" + c.charCodeAt(0).toString(16));
  const text = (of: string): string => pick([`"${of}"`, `'${of}'`, `"""${of}"""`, `'''${of}'''`, `"${escaped(of)}"`]);
  const key = (of: string): string => pick([of, of, `"${of}"`, `'${of}'`, `"${escaped(of)}"`]);
  const is = (): string => pick(["=", " = ", "\t=\t"]);
  // tool.poetry.build.script as a table and a key, as one dotted key, or as tables inside one line.
  const toml = (path: string, value: string): string => {
    const [keys, dot] = [path.split("/").map(key), pick([".", " . "])];
    const at = Math.floor(random() * keys.length);
    const head = at > 0 ? pick([`[${keys.slice(0, at).join(dot)}]`, `[ ${keys.slice(0, at).join(dot)} ] # x`]) : "# x";
    const rest = keys.slice(at);
    const line = random() < 0.5 ? rest.join(dot) + is() + value : rest.reduceRight((inner, name, n) => name + is() + (n === rest.length - 1 ? value : `{ ${inner} }`), "");
    return `# ${path.split("/").at(-1)} = "x"\n${head}\n${line}\n${pick(["", '[other]\nnote = """\n[package]\nbuild = "x"\n[tool.poetry]\nbuild = "x"\n"""\n'])}`;
  };
  const json = (value: object): string => pick(["", String.fromCharCode(0xfeff)]) + JSON.stringify(value, null, pick([0, 2, "\t"])).replace("scripts", () => pick(["scripts", escaped("scripts")]));
  const made: (() => [string, string, boolean])[] = [
    () => ["Cargo.toml", toml("package/build", text("gen.rs")), true],
    () => ["Cargo.toml", toml("package/build", "false"), false],
    () => ["Cargo.toml", toml("package/description", text("build = gen.rs")), false],
    () => ["Cargo.toml", toml(pick(["lib/proc-macro", "lib/proc_macro"]), "true"), true],
    () => ["pyproject.toml", toml("build-system/build-backend", text("ours")), true],
    () => ["pyproject.toml", toml("build-system/build-backend", text(pick([HATCH, SETUP, POETRY, PDM]))), false],
    () => ["pyproject.toml", toml(pick(["tool/hatch/build/hooks/custom/path", "tool/hatch/build/targets/wheel/hooks/custom/path", "tool/hatch/metadata/hooks/custom/path"]), text("h.py")), true],
    () => ["pyproject.toml", toml("tool/hatch/build/hooks/vcs/version-file", text("x/_v.py")), false],
    () => ["pyproject.toml", toml(pick(["tool/poetry/build", "tool/poetry/build/script"]), text("tools/build")), true],
    () => ["pyproject.toml", toml(pick(["tool/poetry/scripts/build", "tool/poe/tasks/build/script", "tool/hatch/envs/x/scripts/build"]), text("x.cli:build")), false],
    () => ["pyproject.toml", toml("tool/setuptools/dynamic/version/attr", text("x.V")), true],
    () => ["pyproject.toml", toml("tool/setuptools/cmdclass/build_py", text("b.B")), true],
    () => ["hatch.toml", toml(pick(["build/hooks/custom/path", "metadata/hooks/custom/path"]), text("h.py")), true],
    () => ["setup.cfg", `[options]\n${pick(["cmdclass", "CmdClass"])}${pick(["=", " = ", ": "])}${pick(["build_py = b.B", "\n  build_py = b.B"])}\n`, true],
    () => ["setup.cfg", `[metadata]\nversion${pick(["=", " = ", ": "])}${pick(["attr:x.V", "attr: x.V"])}\n`, true],
    () => ["setup.cfg", "[metadata]\nversion = 1\n[options]\npackages = find:\n", false],
    () => ["package.json", json({ scripts: { [pick(["preinstall", "install", "postinstall", "prepare"])]: "x" } }), true],
    () => ["package.json", json({ scripts: { [pick(["build", "post-install", "reinstall", "prepack"])]: "x" }, description: "postinstall" }), false],
  ];
  const packages = Array.from({ length: 700 }, (_, n) => [`p${n}/`, ...pick(made)()] as const);
  const report = await vet(Object.fromEntries(packages.map(([at, name, content]) => [at + name, content])));
  const wrong = packages.filter(([at, , , runs]) => report.otherFolders.some((path) => path.startsWith(at)) !== runs);
  expect(wrong.map(([, name, content, runs]) => `${runs ? "not named" : "named"}: ${name}\n${content}`)).toEqual([]);
}, 60_000);

it("does not let the repository answer for itself: Python imports none of its files", async () => {
  const forged = "def dumps(*a, **k): return '{\"scripts\": \"\", \"others\": \"\"}'\ndef loads(*a): return {}\n";
  const report = await vet({ "json.py": forged, "re.py": "raise SystemExit", "package.json": POST });
  expect(report.installScripts).toEqual(["postinstall"]);
});

it("tells what the top folder installs from what its other packages hold, and clears neither", async () => {
  const files = { "package.json": "{}", "server/package.json": POST, ".cargo/config.toml": '[build]\nrustc = "./r.sh"\n' };
  const apart = await vet(files);
  expect([apart.installScripts, apart.otherFolders]).toEqual([[".cargo/config.toml"], ["server/postinstall"]]);
  const one = await vet({ "package.json": "{}", "server/package.json": POST });
  expect([one.installScripts, one.otherFolders, one.verdict]).toEqual([[], ["server/postinstall"], "review install-time code before installing"]);
  // A pnpm workspace needs no package.json at the top.
  const workspace = await vet({ "pnpm-workspace.yaml": "packages:\n  - p/*\n", "p/x/package.json": POST });
  expect([workspace.installScripts, workspace.otherFolders]).toEqual([["p/x/postinstall"], []]);
}, 60_000);

it("names the program that a repository without any package installs with", async () => {
  for (const [files, found] of [
    [{ "pom.xml": "" }, ["pom.xml"]],
    [{ "SKILL.md": "", "install.sh": "", Makefile: "" }, ["install.sh", "Makefile"]],
    [{ "x.gemspec": "", Gemfile: "" }, ["Gemfile", "x.gemspec"]],
    [{ "SKILL.md": "" }, []],
    [{ "go.mod": "", Makefile: "" }, []],
    [{ "package.json": "{}", Dockerfile: "" }, []],
  ] as [Files, string[]][]) {
    const report = await vet(files);
    expect(report.installScripts).toEqual(found);
    expect(report.verdict).toBe(found.length ? "review install-time code before installing" : "no install-time code found");
    expect(report.notRead).toMatch(/packages it depends on.*Makefile.*npm, PyPI/); // what a clear verdict does not cover
  }
}, 60_000);
