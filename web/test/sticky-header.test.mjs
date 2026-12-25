// A sticky column head sticks inside its nearest scroll container. DataTable's sideways scroll box was that container
// at every width, and it never scrolls up or down, so the heads left the screen with the first row. The box must be
// released from xl (1280px) up, where every table fits its column.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const read = (path) => readFileSync(new URL(`../src/components/${path}`, import.meta.url), "utf8");

test("DataTable: its scroll box does not trap the sticky heads on a wide screen", () => {
  const src = read("data-table.tsx");
  assert.match(src, /className=\{`sticky top-0 /, "Th is sticky");
  const box = /<div className="([^"]*overflow-x-auto[^"]*)">\s*<table/.exec(src);
  assert.ok(box, "the table sits in a box that scrolls sideways when it is too narrow");
  assert.ok(box[1].split(" ").includes("xl:overflow-visible"), box[1]);
});

test("DataTable: the ranked table fits the page column at xl, so releasing the box cuts nothing off", () => {
  const width = Number(/minWidthClass="min-w-\[(\d+)px\]"/.exec(read("board-table.tsx"))[1]);
  assert.ok(width <= 1280 - 64 - 20, `${width}px fits 1280px less the gutters and a scroll bar`);
});
