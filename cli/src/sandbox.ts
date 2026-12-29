// `armory sandbox-run <name>`: vet an untrusted component inside an isolated E2B sandbox, never on the
// machine that holds your keys (SOUL.md boundary). The sandbox clones the component's source repository and
// reports what a careful reviewer looks at first: size, manifests, install-time scripts that would run code,
// and whether it ships tests. Nothing from the component runs on the host.
// Needs E2B_API_KEY and the optional `e2b` package; both are checked before anything is booted.
import type { Component } from "./catalog.js";
import { sourceOf } from "./install.js";

export interface SandboxReport {
  component: string;
  repo: string;
  sandboxId: string;
  files: number;
  manifests: string[];
  installScripts: string[];
  /** Install-time code in the other packages of the repository, which the top folder may install too. */
  otherFolders: string[];
  notRead: string;
  hasTests: boolean;
  verdict: "no install-time code found" | "review install-time code before installing";
}
// Said beside every verdict, so that "no install-time code found" is not taken for more than it is.
const NOT_READ = "the packages it depends on, its git submodules, its Makefile, Dockerfile and shell scripts, and the package that npm, PyPI or ghcr.io serves under its name";

// Runs inside the VM, whose image has Python 3.11. Prints one JSON line; it only reads the cloned tree, and -I keeps
// Python from importing a json.py of that tree. It reads every package there, whatever way the top folder names it.
const INSPECT = String.raw`
set -e
cd /home/user/c
files=$(git ls-files | wc -l | tr -d ' ')
manifests=$(ls package.json pyproject.toml setup.py Cargo.toml go.mod requirements.txt 2>/dev/null | tr '\n' ',' || true)
scripts=$(python3 -I -c '
import configparser, json, os, re, sys, tomllib

# A file as one line for each setting, such as .package.build="gen.rs". pip and Cargo read these files with a parser, so a
# setting is the same however it is written. What cannot be read is not cleared.
def settings(path, plain):
    def walk(node, name):
        if isinstance(node, dict): return [name] + [line for key in node for line in walk(node[key], name + "." + key)]
        if isinstance(node, list): return [line for item in node for line in walk(item, name)]
        return [name + "=" + json.dumps(node, default=str)]
    try:
        with open(path, encoding="utf-8-sig") as file: text = file.read()
        if plain.endswith(".json"): return walk(json.loads(text), "")
        if plain.endswith(".toml") or plain == ".cargo/config": return walk(tomllib.loads(text), "")
        if plain.endswith(".cfg"):
            ini = configparser.RawConfigParser()
            ini.read_string(text)
            return walk({name: dict(ini[name]) for name in ini}, "")
        return text.splitlines()
    except Exception: return ["unreadable"]

CODE = re.compile(r"""^unreadable$
    # npm: every script it runs on install (pnpm has one more), and a packed package, which this does not open.
    | ^\.scripts\.(?P<script>(pre|post)?install|prepublish|(pre|post)?(prepare|dependencies)|pnpm:devPreinstall)="[^"]
    | ="(file:|[.~/])[^"]*\.(?i:tgz|tar|tar\.gz)"
    # Cargo: a build script, a macro that runs inside the compiler, a file of the repository as the compiler or the linker.
    | ^\.(package|project)\.build=" | ^\.lib\..*proc.macro(=true|") | (\.rustc[\w-]*|linker|credential-provider)="?[^"]*/
    | ^\.env\..*(\.relative=true|="\.\.?/)
    # pip builds with a backend. These five run code of the repository only through a setting below; any other one may.
    | ^\.build-system\.(backend-path|build-backend="(?!(hatchling\.build|setuptools\.build_meta|poetry\.core\.masonry\.api|pdm\.backend|uv_build)"))
    | ^(\.tool\.hatch)?\.(build|metadata)\b.*\.hooks\.(?!(vcs|version)([.=]|$)) | \.custom-hook= | \.cmdclass | \.command.packages= | ^\.tool\.poetry\.build(\.script)?="
    # A version that is read by running the package, and what Poetry, PDM and Hatch run when they install.
    | \.dynamic\..*\.attr= | ="attr: | \.version\.source="(code|call)" | \.version.format= | describe_command=
    | ^\.tool\.(poetry\.requires-plugins|pdm\.scripts\.(pre|post)_(install|lock|build)) | \.(pre|post)-install-commands= | \.env\.collectors\.custom
    # bun runs its security scanner before it installs.
    | ^\.install\.security\.scanner="[^"]
""", re.X)
# Settings of npm, pnpm and Yarn that name a program or a file to run, or another file of settings, and the scripts in the other
# forms of package.json. npm fills in the environment in a name too, so one with a $ can become any of them.
RUNS = re.compile(r"""^unreadable$ | pnpmfile | yarn-?path | plugins | script-?shell | node-?options.*(require|import|loader)
    | constraintschecks(?!["\x27]?\s*:\s*(false|0)\s*$) | injectenvironment | pnpshebang | ^(?!["\x27\s]*[/@])[^=:]*\$\{
    | (^|[^\w-])(git|scripts|executable|node-gyp|(user|global)config)["\x27]?\s*[:=] | \\[ux]""", re.X | re.I)
READ = dict.fromkeys([".npmrc", ".yarnrc", ".yarnrc.yml", "pnpm-workspace.yaml", "package.yaml", "package.json5"], RUNS)
READ.update(dict.fromkeys(["package.json", "package-lock.json", "npm-shrinkwrap.json", "bunfig.toml", "pyproject.toml", "hatch.toml", "setup.cfg",
    "cargo.toml", ".cargo/config.toml", ".cargo/config"], CODE))
# Files that run because they are there, each with the file that has to be beside it (Yarn gives the variables in .env.yarn to
# every program it starts), and the folders from which PDM and Poetry load plugins.
THERE = {"setup.py": "", ".pnpmfile.cjs": "", ".pnpmfile.mjs": "", ".env.yarn": "", "binding.gyp": "package.json", "build.rs": "cargo.toml", "pdm_build.py": "pyproject.toml"}
PLUGINS = {".pdm-plugins": "", ".poetry": "plugins"}
# pip builds a pyproject.toml that names no backend with an older one, which puts the folder first on the path of Python. It then
# imports a csv.py or a Cython folder from there, and runs the entry points of an .egg-info folder.
def early(folder, item):
    path, (stem, _, kind) = os.path.join(folder, item), item.partition(".")
    inside = os.listdir(path) if os.path.isdir(path) else []
    module = stem in sys.stdlib_module_names or stem in ("Cython", "trove_classifiers", "wheel")
    return "entry_points.txt" in inside or module and (kind.endswith(("py", "pyc", "pyd", "so")) or stem == "Cython" or any(name.startswith("__init__.") for name in inside))
# A top folder with none of these packages installs with one of the programs after them.
PACKAGES = ["package.json", "package.yaml", "package.json5", "pyproject.toml", "setup.py", "requirements.txt", "cargo.toml", "go.mod"]
PROGRAMS = re.compile(r"(gnu)?makefile|dockerfile|configure|cmakelists\.txt|meson\.build|build\.(gradle|gradle\.kts|sh|zig)|pom\.xml|gemfile"
    r"|.*\.gemspec|composer\.json|mix\.exs|package\.swift|(install|setup)\.(sh|ps1)")

# Names are compared without capitals: on a Mac or a Windows disk pip runs Setup.py as setup.py.
top = {name.casefold(): name for name in os.listdir(".")}
workspace = "pnpm-workspace.yaml" in top or any(
    re.match(r"\.(tool\.uv\.)?workspaces?\b", line) for name in top if name in READ for line in settings(top[name], name))
own = [] if any(name in top for name in PACKAGES) else [top[name] for name in sorted(top) if PROGRAMS.fullmatch(name)]
others = []
for folder, inner, names in os.walk("."):
    inner[:] = sorted(name for name in inner if name != ".git")
    beside = {name.casefold() for name in names} | {""}
    code = [item for item in inner if item.casefold() in PLUGINS and os.path.isdir(os.path.join(folder, item, PLUGINS[item.casefold()]))]
    for name in sorted(names):
        plain = (".cargo/" if folder.endswith("/.cargo") else "") + name.casefold()
        if plain in READ:
            lines = settings(os.path.join(folder, name), plain)
            hits = [READ[plain].search(line) for line in lines]
            code += [hit.groupdict().get("script") or name for hit in hits if hit]
            if plain == "pyproject.toml" and not any(line.startswith(".build-system.build-backend=") for line in lines):
                code += [item for item in inner + names if early(folder, item)]
        elif plain in THERE and THERE[plain] in beside: code.append(name)
    (own if workspace or folder in (".", "./.cargo") else others).extend(os.path.join(folder, item)[2:] for item in code)
print(json.dumps({"scripts": ",".join(dict.fromkeys(own)), "others": ",".join(dict.fromkeys(others))})[1:-1])
')
tests=$( (ls -d test tests __tests__ spec 2>/dev/null || true) | head -1)
printf '{"files":%s,"manifests":"%s",%s,"tests":"%s"}\n' "$files" "$manifests" "$scripts" "$tests"
`;

// The slice of the e2b SDK this file uses, typed here so the CLI compiles without the optional package.
interface E2BSandbox {
  sandboxId: string;
  commands: { run(cmd: string, opts?: { timeoutMs?: number }): Promise<{ exitCode: number; stdout: string; stderr: string }> };
  kill(): Promise<unknown>;
}
interface E2BModule {
  Sandbox: { create(opts: { timeoutMs: number }): Promise<E2BSandbox> };
}
const E2B_PACKAGE = "e2b";

// One word of a shell command, whatever it holds.
const quoted = (word: string): string => `'${word.replace(/'/g, "'\\''")}'`;

// What `armory install` would take: the repository, the branch or tag ("HEAD" for the default one) and the folder the
// component sits in, "" for the root, because a row can point inside a monorepo or at another branch.
function placeOf(component: Component): { url: string; branch: string; folder: string } {
  const ref = sourceOf(component);
  if (!ref || !/^[\w.-]+\/[\w.-]+$/.test(`${ref.owner}/${ref.repo}`)) throw new Error(`"${component.name}" has no GitHub source repository to vet`);
  const folder = decodeURIComponent(ref.isFile ? ref.path.replace(/\/?[^/]+$/, "") : ref.path).replace(/\/+$/, "");
  return { url: `https://github.com/${ref.owner}/${ref.repo}`, branch: decodeURIComponent(ref.ref), folder };
}

export async function sandboxVet(component: Component): Promise<SandboxReport> {
  if (!process.env.E2B_API_KEY) {
    throw new Error("E2B_API_KEY is not set. Get a key at https://e2b.dev and export it, then run again.");
  }
  const { url, branch, folder } = placeOf(component);
  let Sandbox: E2BModule["Sandbox"];
  try {
    ({ Sandbox } = (await import(E2B_PACKAGE)) as E2BModule);
  } catch {
    throw new Error("the optional `e2b` package is missing. Install the CLI from npm (`npm i -g @namanparikh/armory`), which brings it, then run again.");
  }
  const sandbox = await Sandbox.create({ timeoutMs: 180_000 });
  try {
    const from = branch === "HEAD" ? "" : `--branch ${quoted(branch)} `;
    const clone = await sandbox.commands.run(`git clone --depth 1 ${from}${url} /home/user/c`, { timeoutMs: 120_000 });
    if (clone.exitCode !== 0) throw new Error(`clone failed inside the sandbox: ${clone.stderr.slice(0, 200)}`);
    const inspect = async (folder: string) => {
      const script = folder ? INSPECT.replace("cd /home/user/c", () => `cd ${quoted(`/home/user/c/${folder}`)}`) : INSPECT;
      const out = await sandbox.commands.run(script, { timeoutMs: 60_000 });
      if (out.exitCode !== 0) throw new Error(`could not inspect ${folder || "the repository"} inside the sandbox: ${out.stderr.slice(0, 200)}`);
      const raw = JSON.parse(out.stdout.trim().split("\n").pop() || "{}") as {
        files: number; manifests: string; scripts: string; others?: string; tests: string;
      };
      const manifests = raw.manifests ? raw.manifests.split(",").filter(Boolean) : [];
      const scripts = raw.scripts ? raw.scripts.split(",").filter(Boolean) : [];
      // pip runs setup.py when it installs from source, so the file is itself install-time code.
      if (manifests.includes("setup.py")) scripts.push("setup.py");
      const others = raw.others ? raw.others.split(",").filter(Boolean) : [];
      const inFolder = (name: string): string => (folder ? `${folder}/${name}` : name);
      return { files: raw.files, tests: raw.tests, manifests: manifests.map(inFolder), scripts: scripts.map(inFolder), others };
    };
    const root = await inspect("");
    // The component's own folder and those between it and the top one: the package it belongs to can sit in any of them.
    const parts = folder.split("/").filter(Boolean);
    const below = [];
    for (let depth = 1; depth <= parts.length; depth += 1) below.push(await inspect(parts.slice(0, depth).join("/")));
    const all = [root, ...below];
    const installScripts = [...new Set(all.flatMap((f) => f.scripts))];
    // A component that is only files, such as a skill, belongs to no package, so the others are not installed with it.
    const isPackage = !folder || below.some((f) => f.manifests.length > 0);
    const otherFolders = isPackage ? root.others.filter((name) => !installScripts.includes(name)) : [];
    return {
      component: component.name,
      repo: url,
      sandboxId: sandbox.sandboxId,
      files: Number(root.files) || 0,
      manifests: all.flatMap((f) => f.manifests),
      installScripts,
      otherFolders,
      notRead: NOT_READ,
      hasTests: all.some((f) => f.tests),
      verdict: installScripts.length || otherFolders.length ? "review install-time code before installing" : "no install-time code found",
    };
  } finally {
    await sandbox.kill();
  }
}
