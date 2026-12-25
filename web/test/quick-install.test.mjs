// The card's Install tray offers only harnesses the CLI can install to, so its command writes where the tray says.
// The component is TSX, which Node does not strip, so the list it maps is read from its source; the command and
// the CLI's harness list are the real modules.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { HARNESSES, installCommand } from "../src/lib/install-targets.ts";
import { isCli } from "../../cli/src/targets.ts";

const source = (file) => readFileSync(new URL(`../src/components/${file}`, import.meta.url), "utf8");

test("QuickInstall: every harness offered is one the CLI takes, and the command names it", () => {
  const shared = source("install-snippet.tsx").match(/INSTALL_HARNESSES = (\[[^\]]+\]) as const/);
  assert.ok(shared, "install-snippet.tsx declares INSTALL_HARNESSES");
  const lists = { HARNESSES, INSTALL_HARNESSES: JSON.parse(shared[1]) };
  const mapped = source("quick-install.tsx").match(/\{(\w+)\.map\(\(h\)/);
  assert.ok(mapped, "quick-install.tsx maps a harness list");
  const offered = lists[mapped[1]];
  assert.ok(offered?.length > 0, `${mapped[1]} is a known harness list`);
  for (const h of offered) {
    assert.ok(isCli(h), `${h} is a --cli value`);
    assert.equal(installCommand("x", h), `armory install x --cli ${h}`);
  }
});
