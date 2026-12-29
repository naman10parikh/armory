// shelf.mjs — where a new contributor-feed row goes: its shelf (type) and its slug, which together make its URL,
// /e/<type>/<slug>, and the name its page shows (moved from scripts/ingest-sentinel-feed.mjs so they can be tested).
//
// Shelf assignment. The old version was a three-way guess that sent EVERYTHING non-MCP,
// non-memory to `clis-tools` — which quietly inflated our best-scored shelf with things that are
// not CLIs and starved the thin ones (skills 29 scored of 1,134, hooks 18 of 140). The repo
// description is already fetched for the frontmatter, so classify on it. Deterministic, no LLM
// (hard rule: no per-submission model call). Patterns are deliberately high-precision — a wrong
// shelf is worse than the honest default, so anything unmatched still falls through to clis-tools.
const SHELF = [
  ["mcps", /\bmcp\b|model context protocol/i],
  ["skills", /\b(claude|agent|ai)[- ]skills?\b|\bskill[- ](file|pack|library|collection|set)s?\b|^skills?\b/i, /(^|[-_.])skills?$/i],
  ["hooks", /\bhooks?\b(?=.*\b(claude|agent|lifecycle|pre-?tool|post-?tool|commit)\b)|\b(pre|post)-?tool-?use\b/i],
  ["subagents", /\bsub-?agents?\b/i],
  ["evals", /\b(eval|evals|evaluation|benchmark|benchmarking|bench|leaderboard)\b/i, /bench$/i], // "bench": terminal-bench-2-1 (CP143)
  ["observability", /\b(observability|tracing|telemetry|opentelemetry)\b/i],
  ["memory", /\bmem(ory)?\b|-mem\b/i],
];

// MCP is read from the name, the URL and the description's first sentence: what the repository says it is.
// Further on, "Detect vulnerabilities in agent configurations, MCP servers, and tool permissions" is what a
// scanner works on, not what it is, and it filed AgentShield, a command-line scanner, under mcps (CP143).
const firstSentence = (text) => String(text || "").trim().split(/(?<=[.!?])\s+/)[0];

// A third entry is read on the repository's own name alone: "slavingia/skills" and "TIGER-AI-Lab/WebsiteBench" say
// what they are there, and their descriptions do not. GitHub topics are not read: they are written to be found, and
// gemini-cli carries "mcp-server" (28 December 2026).
export function typeOf(name, url, description = "") {
  const repo = String(url || "").replace(/\/+$/, "").split("/").pop();
  for (const [type, re, own] of SHELF) {
    const hay = `${name} ${url} ${type === "mcps" ? firstSentence(description) : description}`;
    if (re.test(hay) || (own && own.test(repo))) return type;
  }
  return "clis-tools";
}

// What a README says first, for a repository whose own description is empty: "cited by 1 practitioner note" tells a
// visitor nothing. The first paragraph of plain words, cut at a sentence. "" when there is none.
export function readmeLine(md, repo = "") {
  const own = String(repo).split("/").pop().toLowerCase().replace(/[^a-z0-9]/g, "");
  const text = String(md || "").replace(/<!--[\s\S]*?-->|```[\s\S]*?```/g, "").replace(/<[^>]+>/g, " ").replace(/\r/g, "");
  for (const block of text.split(/\n\s*\n/).filter((b) => b.trim()).slice(0, 9)) {
    if (/^\s*(#|\||[-*+] |\d+\. |={3}|-{3})/.test(block)) continue;
    const line = block.replace(/!\[[^\]]*\]\([^)]*\)/g, "").replace(/\[([^\]]*)\]\([^)]*\)/g, "$1").replace(/[*_`>]+/g, "").replace(/\s+/g, " ").trim();
    const said = line.replace(/(^|[.!?] )[^.!?]*:$/, "$1").trim(); // "It adds:" introduces a list that is not here
    const words = said.match(/[a-z][a-z'-]+/gi) || [];
    // Seven words at least, and not a list of authors (mostly capitals), a leftover link, or a pointer elsewhere.
    if (said.length < 40 || words.length < 7 || words.filter((w) => /^[A-Z]/.test(w)).length > words.length * 0.45) continue;
    // It says what the thing is: it names the repository early on, or opens the way such a sentence does.
    const names = own.length > 2 && said.slice(0, 45).toLowerCase().replace(/[^a-z0-9]/g, "").includes(own);
    if (/\]\(|\]:|\[!|&\w+;|pip install|npm i|anonymous|^#|\s#\s/i.test(said)) continue;
    if (!names && !/^(an? |the (code|official)|this (repo|project|package)\w* (contains|provides|is an? )|code (for|to)|official |we (introduce|present|propose) |sample code)/i.test(said)) continue;
    if (said.length <= 220) return said;
    const cut = said.slice(0, 220);
    const stop = Math.max(cut.lastIndexOf(". "), cut.lastIndexOf("! "), cut.lastIndexOf("? "));
    return stop > 60 ? cut.slice(0, stop + 1) : `${cut.slice(0, cut.lastIndexOf(" "))}...`;
  }
  return "";
}

// The licence GitHub reads from the repository. "NOASSERTION" means there is a licence file that GitHub cannot name.
export const licenceOf = (spdx) => (!spdx ? "unknown" : spdx === "NOASSERTION" ? "custom, see the repository" : spdx);

// The slug a new row takes: its own when no row holds it. When a row of a different GitHub repository holds it
// (the Playwright MCP row, github.com/microsoft/playwright-mcp, holds microsoft-playwright), the first free -2,
// -3, the suffix the catalog already uses. null when a row of the same repository holds the slug or a suffixed
// one (the tool is listed already), or when a holder names no repository to compare. Existing rows keep their
// slugs, so no URL changes.
// The name a person sees on a new row that had to take a suffix: its own slug. The Playwright MCP row holds
// microsoft-playwright, so microsoft/playwright's page is /e/clis-tools/microsoft-playwright-2 and its heading
// reads "microsoft-playwright". undefined when the row got its own slug, which is then its name.
export const titleFor = (own, slug) => (slug && slug !== own ? own : undefined);

const ownerRepo = (url) => {
  const m = String(url || "").match(/github\.com\/([^/\s#?]+)\/([^/\s#?]+)/i);
  return m ? `${m[1]}/${m[2].replace(/\.git$/i, "")}`.toLowerCase() : null;
};
export function freeSlug(base, url, components) {
  const repo = ownerRepo(url);
  const held = new Map();
  for (const c of components || []) held.set(c.name, [...(held.get(c.name) || []), c]);
  for (let n = 1; ; n++) {
    const slug = n === 1 ? base : `${base}-${n}`;
    const rows = held.get(slug);
    if (!rows) return slug;
    if (!repo || rows.some((r) => { const k = ownerRepo(r.source_url); return !k || k === repo; })) return null;
  }
}
