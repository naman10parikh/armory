// The signals a card can state from the raw catalog fields alone, when it was handed no scored row. The same
// rules as lib/rank.mjs computeRows: stars belong to a GitHub repository root, a figure from any other source is
// an install count, a file inside a repository has not earned its parent's stars, and 0 is no signal.
import type { SignalValues } from "@/components/signals-row";
import type { Component } from "./types";

const STAR_CEILING = 500_000; // lib/rank.mjs STAR_CEILING
// lib/rank.mjs ROOT_IN_DISGUISE: a repository root, also written as #readme, .git or /tree/main.
const REPO_ROOT = /^https?:\/\/(?:www\.)?github\.com\/([^/\s#?]+)\/([^/\s#?]+?)(?:\.git)?\/?(?:\/tree\/[^/\s#?]+\/?)?(?:[#?].*)?$/i;

export function rawSignals(c: Pick<Component, "source_url" | "source_repo" | "stars" | "eval_score">): SignalValues {
  const url = (c.source_url || c.source_repo || "").trim();
  const count = typeof c.stars === "number" && c.stars > 0 ? c.stars : null;
  const isGithub = /github\.com/i.test(url);
  return {
    tested: typeof c.eval_score === "number" ? c.eval_score : null,
    mentions: null,
    stars: count != null && count <= STAR_CEILING && REPO_ROOT.test(url) ? count : null,
    forks: null,
    usage: isGithub ? null : count,
  };
}
