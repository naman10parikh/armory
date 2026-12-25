// The path a detail page names is the one `armory install` writes (web/src/lib/install-targets.ts buildSnippet,
// cli/src/install.ts installHook): a hook keeps its source file's name. Node strips the TypeScript: run with Node
// 22.6 or newer and --experimental-strip-types, or plain node from 23.6.
import { test } from "node:test";
import assert from "node:assert/strict";
import { buildSnippet } from "../src/lib/install-targets.ts";

const row = (type, source_url) => ({ name: "block-rm", type, description: "", source_url });

test("buildSnippet: a hook's path ends in its source file's name", () => {
  const s = buildSnippet(row("hooks", "https://github.com/o/r/blob/main/hooks/pre_tool_use.py#L3"), "claude");
  assert.equal(s.file, ".claude/hooks/pre_tool_use.py");
  assert.ok(s.config.includes(".claude/hooks/pre_tool_use.py\n"), s.config);
});

test("buildSnippet: a hook that points at a whole repository names only the folder", () => {
  assert.equal(buildSnippet(row("hooks", "https://github.com/o/r"), "cursor").file, ".cursor/hooks/");
});

test("buildSnippet: a skill and a rule keep the component's name", () => {
  const url = "https://github.com/o/r/blob/main/x/other.md";
  assert.equal(buildSnippet(row("skills", url), "claude").file, ".claude/skills/block-rm/SKILL.md");
  assert.equal(buildSnippet(row("claudemd-rules", url), "cursor").file, ".cursor/rules/block-rm.mdc");
});
