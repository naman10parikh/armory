// A note's `related:` list holds bare names, and a name can repeat across types: cloud-architect is a sub-agent and
// an MCP server. The lists name rows from the note's own collection, so its own type is looked in first.
import type { Component } from "./types";

/** The components a row's `related` names point at, in that order; a name the catalog lacks is left out. */
export function relatedTo(component: Component, all: readonly Component[]): Component[] {
  return component.related
    .map((r) => all.find((e) => e.name === r && e.type === component.type) ?? all.find((e) => e.name === r))
    .filter((e): e is Component => Boolean(e));
}
