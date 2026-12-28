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
  hasTests: boolean;
  verdict: "no install-time code found" | "review install-time code before installing";
}

// Runs inside the VM. Prints one JSON line; it only reads the cloned tree.
const INSPECT = String.raw`
set -e
cd /home/user/c
files=$(git ls-files | wc -l | tr -d ' ')
manifests=$(ls package.json pyproject.toml setup.py Cargo.toml go.mod requirements.txt 2>/dev/null | tr '\n' ',' || true)
scripts=""
if [ -f package.json ]; then
  # Every script npm runs on install, in the package and in the workspaces a root installs with it.
  scripts=$(git ls-files -z '*/package.json' | node -e '
    const { existsSync, readFileSync } = require("fs");
    const on = ["preinstall", "install", "postinstall", "prepublish", "preprepare", "prepare", "postprepare", "dependencies"];
    const found = (file) => on.filter((k) => (require("./" + file).scripts || {})[k]).map((k) => file.replace("package.json", k));
    const inside = (file) => { try { return found(file); } catch { return []; } };
    const others = readFileSync(0, "utf8").split("\0").filter(Boolean);
    const workspaces = require("./package.json").workspaces || existsSync("pnpm-workspace.yaml") ? others : [];
    const all = [...found("package.json"), ...workspaces.flatMap(inside)].join(",");
    console.log(JSON.stringify(all).slice(1, -1)); // printed inside a JSON string below, whatever a folder is called
  ')
fi
# npm builds a binding.gyp with node-gyp when it installs, and cargo runs build.rs: neither is named as a script.
if [ -f package.json ] && [ -f binding.gyp ]; then scripts="$scripts,binding.gyp"; fi
if [ -f Cargo.toml ] && [ -f build.rs ]; then scripts="$scripts,build.rs"; fi
if [ -f Cargo.toml ] && grep -qE '^ *build *= *"' Cargo.toml; then scripts="$scripts,Cargo.toml"; fi
# pip builds what pyproject.toml describes, and that can name code of the repository's own: a backend or a build hook.
if [ -f pyproject.toml ] && grep -qE 'backend-path|hooks\.custom|cmdclass|^ *(build|script) *= *"[^" ]*\.py"' pyproject.toml; then scripts="$scripts,pyproject.toml"; fi
tests=$( (ls -d test tests __tests__ spec 2>/dev/null || true) | head -1)
printf '{"files":%s,"manifests":"%s","scripts":"%s","tests":"%s"}\n' "$files" "$manifests" "$scripts" "$tests"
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
        files: number; manifests: string; scripts: string; tests: string;
      };
      const manifests = raw.manifests ? raw.manifests.split(",").filter(Boolean) : [];
      const scripts = raw.scripts ? raw.scripts.split(",").filter(Boolean) : [];
      // pip runs setup.py when it installs from source, so the file is itself install-time code.
      if (manifests.includes("setup.py")) scripts.push("setup.py");
      const inFolder = (name: string): string => (folder ? `${folder}/${name}` : name);
      return { files: raw.files, tests: raw.tests, manifests: manifests.map(inFolder), scripts: scripts.map(inFolder) };
    };
    const root = await inspect("");
    const own = folder ? await inspect(folder) : null;
    const manifests = [...root.manifests, ...(own?.manifests ?? [])];
    const installScripts = [...root.scripts, ...(own?.scripts ?? [])];
    return {
      component: component.name,
      repo: url,
      sandboxId: sandbox.sandboxId,
      files: Number(root.files) || 0,
      manifests,
      installScripts,
      hasTests: Boolean(root.tests || own?.tests),
      verdict: installScripts.length ? "review install-time code before installing" : "no install-time code found",
    };
  } finally {
    await sandbox.kill();
  }
}
