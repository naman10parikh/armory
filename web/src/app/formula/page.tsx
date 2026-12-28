// /formula — how the Universal score works, shown rather than explained.
//
// Every figure on this page is computed from catalog.json at build time with the SAME engine the
// leaderboard and the API use (lib/rank.mjs), so the page can never drift from the ranking. Examples
// are chosen by CRITERIA (the most-starred single-signal tool, the highest-scoring tool, …) rather
// than hardcoded names, so they stay true as the catalog grows.
import type { Metadata } from "next";
import { readCatalogText } from "@/lib/catalog-file";
import { titleOf } from "@/lib/format";
// @ts-expect-error — vendored plain-ESM engine (web/lib/rank.mjs, copied by scripts/copy-data.mjs)
import { computeRows, WEIGHTS, BLEND, MIN_POOL } from "../../../lib/rank.mjs";
import {
  Coverage,
  HeadToHead,
  Ladder,
  Section,
  Signals,
  WorkedTable,
  type Rung,
  type Worked,
} from "@/components/score-explainer";
import { clampWords } from "@/components/data-table";
import { Info } from "@/components/info-mark";
import { signalWords } from "@/components/signals-row";

export const runtime = "nodejs";

export const metadata: Metadata = {
  title: "Formula · Armory",
  description:
    `One score per component: each public signal becomes a percentile within its own kind; the strongest counts ${BLEND.base} and the second strongest ${BLEND.others}, so more evidence can never lower it.`,
};

// The weights and the blend are IMPORTED from the engine, never re-typed here. A hand-typed mirror
// used to live on this line, and it drifted: the page printed `(100×1.4 + …) = 93.70` next to the
// 92.9 the engine actually computed (docs/FORMULA-AUDIT.md §H12). Now there is one object, so the
// arithmetic on this page cannot disagree with the ranking.
const W = WEIGHTS as Record<string, number>;
const REPO = "https://github.com/naman10parikh/armory";
const B = BLEND as { base: number; others: number };

// Every signal the engine scores on, in the order they read best on the page.
const SIGNALS = ["tested", "mentions", "stars", "forks", "usage"] as const;
type Signal = (typeof SIGNALS)[number];
// Words, not glyphs (the site's rule, components/signals-row.tsx; CP138 T51).
const WHAT: Record<string, string> = {
  tested: "Installed and run by Armory",
  mentions: "Cited in published sources",
  stars: "GitHub stars",
  forks: "Repository forks",
  usage: "Registry install count",
};
const WHO: Record<string, string> = {
  tested: "Source: Armory",
  mentions: "Source: articles and posts",
  stars: "Source: GitHub",
  forks: "Source: GitHub",
  usage: "Source: Smithery, mcp.so",
};

interface Row {
  name: string;
  /** The catalog's title, when the slug alone would not do; the examples print `title || name`. */
  title?: string;
  /** GitHub answered 0 stars. The engine reads 0 and "never answered" as the same missing signal. */
  zeroStars?: boolean;
  desc: string;
  url: string | null;
  kind: string;
  stale: boolean;
  pushed_at: string | null;
  signals: Record<Signal, number | null>;
  scores: {
    universal: number | null;
    tested: number | null;
    popular: number | null;
    practitioner: number | null;
    evidence: number;
    /** the percentile this row earned on each signal it holds */
    pct: Partial<Record<Signal, number>>;
    /** the signal that produced the strongest percentile — the `base` term */
    base: Signal | null;
    /** the signal that produced the second-strongest percentile — the `others` term */
    second: Signal | null;
    /** the second-strongest percentile, or null when the row holds one signal */
    others: number | null;
  };
  primary: { key: string; value: number | null; pct: number } | null;
}

function load(): Row[] {
  const cat = JSON.parse(readCatalogText());
  const rows = computeRows(cat.components) as Row[];
  // The engine keeps the catalog's order (row i is component i) but not its `title`.
  (cat.components as { title?: unknown; stars?: unknown }[]).forEach((c, i) => {
    rows[i].zeroStars = c.stars === 0;
    const title = titleOf(c);
    if (title) rows[i].title = title;
  });
  return rows;
}

const n = (v: number) => v.toLocaleString();
// Four decimals, as the engine keeps, trailing zeros dropped (two rounded 40.597 up to 40.6 beside the
// score 40.5). The two halves are shown EXACT so they always add to the
// score; only the final score is cut to one decimal, never rounded up, and §04 says so.
const ex = (v: number) => String(+v.toFixed(4));

/**
 * Turn a row into its visible arithmetic — the proof the formula is not a black box.
 * The engine hands over the percentile per signal and which two are the `base` and the `second`, so
 * this only formats what was already computed. It cannot print a different sum.
 */
function work(r: Row, tier: string): Worked {
  const { pct, base, second, others } = r.scores;
  const held = SIGNALS.filter((s) => pct[s] != null);
  // A failed install test earns no percentile (lib/rank.mjs), so it is named beside the sum and is no part of it.
  const failed = r.signals.tested === 0 ? [`${signalWords("tested", 0)}  (adds nothing)`] : [];
  if (!held.length || !base) {
    return { name: r.title || r.name, desc: clampWords(r.desc, 90), tier, parts: failed[0] ?? "Unmeasured", math: "No Value", score: "—" };
  }
  const mark = (s: Signal) => (s === base ? "  ← strongest" : s === second ? "  ← second" : "  (not used: weaker than both)");
  const parts = [...held.map((s) => `${signalWords(s, r.signals[s] as number)} → p${pct[s]}${mark(s)}`), ...failed].join("\n");
  // others = the second-strongest percentile; a weaker third signal is not used, so it cannot cost points
  const othersMath = second ? `${B.others} × ${pct[second]}` : `${B.others} × 0 (no second signal)`;
  return {
    name: r.title || r.name,
    desc: clampWords(r.desc, 90),
    tier,
    parts,
    math: `${B.base} × ${pct[base]}  +  ${othersMath}\n= ${ex(B.base * (pct[base] as number))} + ${ex(B.others * (others ?? 0))}`,
    // One decimal on every row: String() printed "100", "79" and "49.2" in one column (CP138 T23).
    score: r.scores.universal == null ? "—" : r.scores.universal.toFixed(1),
  };
}

export default function FormulaPage() {
  const rows = load();
  const total = rows.length;
  const ranked = rows.filter((r) => r.scores.universal != null);
  const byUniversal = (a: Row, b: Row) => (b.scores.universal ?? 0) - (a.scores.universal ?? 0);

  // ── the signals, with real coverage. Weight comes from the engine's WEIGHTS, never re-typed. ──
  const count = (s: Signal) => rows.filter((r) => r.signals[s] != null).length;
  const cards = SIGNALS.map((s) => ({
    key: s, what: WHAT[s], who: WHO[s], weight: W[s], rows: count(s),
  })).map((c) => ({ ...c, pctOfCatalog: (100 * c.rows) / total }));

  // ── the ladder: what a star count is actually worth ────────────────────────────────────────
  // Repo roots only. A star's percentile is measured inside its own kind, so mixing repos with files
  // inside repos here would draw a ladder whose rungs came from two different pools.
  const starred = rows
    .filter((r) => r.signals.stars != null && r.kind === "github-root")
    .sort((a, b) => (a.signals.stars ?? 0) - (b.signals.stars ?? 0));
  const median = starred[Math.floor(starred.length / 2)];
  const rungAt = (target: number, note?: string): Rung | null => {
    const hit = starred.find((r) => (r.signals.stars ?? 0) >= target);
    return hit ? { raw: n(hit.signals.stars as number), pct: hit.scores.popular ?? 0, note } : null;
  };
  const medianRung: Rung | null = median
    ? { raw: n(median.signals.stars as number), pct: median.scores.popular ?? 0, note: "Median repository" }
    : null;
  const rungs = [
    rungAt(1),
    medianRung,
    rungAt(100),
    rungAt(5000),
    rungAt(100000, "Top compressed: 5,000 to 100,000 stars is about 1 point"),
  ].filter((x): x is Rung => x !== null);

  // ── the head-to-head: most stars in the catalog vs the highest score ───────────────────────
  const loudest = rows
    .filter((r) => r.signals.stars != null && r.scores.evidence === 1)
    .sort((a, b) => (b.signals.stars ?? 0) - (a.signals.stars ?? 0))[0];
  const best = [...ranked].sort(byUniversal)[0];

  // ── worked examples, picked by criteria (never hardcoded names) ────────────────────────────
  const threeSignal = rows.filter((r) => r.scores.evidence >= 3).sort(byUniversal)[0];
  const twoSignal = rows.filter((r) => r.scores.evidence === 2 && r.signals.stars != null).sort(byUniversal)[0];
  const mostUsed = rows.filter((r) => r.signals.usage != null).sort((a, b) => (b.signals.usage ?? 0) - (a.signals.usage ?? 0))[0];
  const failed = rows.find((r) => r.signals.tested === 0);
  const blankRow = rows.find((r) => r.scores.universal == null);
  const examples: Worked[] = [
    threeSignal ? work(threeSignal, `${threeSignal.scores.evidence} Signals`) : null,
    twoSignal ? work(twoSignal, "2 Signals") : null,
    loudest ? work(loudest, "1 Signal · Most Stars") : null,
    mostUsed ? work(mostUsed, "Registry Listing") : null,
    median ? work(median, "Median") : null,
    failed ? work(failed, "Tested · Failed") : null,
    blankRow ? work(blankRow, "Unmeasured") : null,
  ].filter((x): x is Worked => x !== null);

  // ── coverage: why the rest is blank, and whose problem that is ─────────────────────────────
  // `kind` is the engine's own classifier (the same one that picks each signal's percentile pool),
  // so these buckets can never disagree with how a row was actually scored.
  const blank = rows.filter((r) => r.scores.universal == null);
  const root = blank.filter((r) => r.kind === "github-root" && r.zeroStars);
  const unread = blank.filter((r) => r.kind === "github-root" && !r.zeroStars);
  const inside = blank.filter((r) => r.kind === "github-file");
  const elsewhere = blank.filter((r) => r.kind !== "github-root" && r.kind !== "github-file" && r.url);
  const nowhere = blank.filter((r) => !r.url);
  const stale = rows.filter((r) => r.stale).length;
  const dated = rows.filter((r) => r.pushed_at).length;
  const repos = new Set(
    blank
      .map((r) => (r.url || "").match(/github\.com\/([^/]+)\/([^/#?]+)/i))
      .filter((m): m is RegExpMatchArray => m !== null)
      .map((m) => `${m[1]}/${m[2]}`.toLowerCase()),
  );

  return (
    <main style={{ maxWidth: 1240, margin: "0 auto", padding: "40px 24px 96px" }}>
      {/* One title size across the site (CP147): 27px, as on every other page. */}
      <h1 style={{ fontFamily: "var(--font-display), Georgia, serif", fontSize: 27, fontWeight: 600, lineHeight: 1.15, color: "var(--text-hi)", letterSpacing: "-0.01em", margin: "0 0 10px" }}>
        Formula
      </h1>
      <p style={{ color: "var(--text-muted)", fontSize: 16, margin: "0 0 56px" }}>
        One score from {SIGNALS.length} public signals, each ranked within its own kind
      </p>

      <Section
        n="01"
        title="Signals"
        lead={`${cards.length} signals. A component is scored on the ones it holds; a missing signal or a recorded zero costs nothing.`}
        info={`The last ${Math.round(100 * B.others)} points need a second signal (Confidence). A signal's weight only decides which one leads when two rank the same.`}
      >
        <Signals cards={cards} />
      </Section>

      <Section
        n="02"
        title="Percentiles"
        lead="Each number becomes its percentile within its own kind: stars against stars, installs against installs. p90 means higher than 90% of its kind."
        info={`A kind with fewer than ${MIN_POOL} measured rows is ranked against every kind. A link listed twice counts once.`}
      >
        <Ladder rungs={rungs} unit="stars" />
      </Section>

      {loudest && best ? (
        <Section
          n="03"
          title="Confidence"
          lead={`Score = ${B.base} × the strongest percentile + ${B.others} × the second strongest. One signal caps a score at ${Math.round(100 * B.base)}.`}
          info="One signal can be luck, a launch or marketing; agreeing sources are stronger evidence. A third signal counts only when it beats one of the two, so more evidence never lowers a score."
        >
          <HeadToHead
            left={{
              name: loudest.title || loudest.name,
              headline: n(loudest.signals.stars as number),
              headlineLabel: "stars",
              signals: loudest.scores.evidence,
              score: loudest.scores.universal ?? 0,
              verdict: "Unconfirmed",
            }}
            right={{
              name: best.title || best.name,
              headline: n((best.signals.stars ?? best.signals.usage ?? 0) as number),
              headlineLabel: best.signals.stars != null ? "stars" : "installs",
              signals: best.scores.evidence,
              score: best.scores.universal ?? 0,
              verdict: "Corroborated",
            }}
          />
        </Section>
      ) : null}

      <Section
        n="04"
        title="Worked Examples"
        lead="Real rows. Each sum uses the engine's own numbers."
        info="The score is cut to one decimal, never rounded up, so only a perfect row shows 100.0. Ranked tables print three decimals, or four when three would make two scores look alike; equal scores share a rank."
      >
        <WorkedTable rows={examples} />
      </Section>

      <Section
        n="05"
        title="Coverage"
        lead={`${n(blank.length)} unranked rows across ${n(repos.size)} GitHub repositories.`}
        info="A repository can appear in more than one row, so the counts below are rows. Most have nothing to measure yet."
      >
        <Coverage
          ranked={ranked.length}
          total={total}
          buckets={[
            { rows: root.length, label: "Repository with 0 stars", fix: "Needs a first star", fixable: false },
            { rows: unread.length, label: "Repository with no star count on file", fix: "Needs a GitHub read", fixable: true },
            { rows: inside.length, label: "File inside a repository (the parent's stars are not counted)", fix: "Needs its own signal", fixable: true },
            { rows: elsewhere.length, label: "Registry listing with install counts", fix: "Pending registry fetch", fixable: true },
            { rows: nowhere.length, label: "No public source", fix: nowhere.length ? "Unrankable" : "None", fixable: false },
          ]}
        />
        {/* Stale and the tie order, as labels; the reasoning is behind the mark (CP147). */}
        <p style={{ color: "var(--text-muted)", fontSize: 13, marginTop: 18, display: "flex", flexWrap: "wrap", alignItems: "center", gap: 6 }}>
          <span>
            <strong style={{ color: "var(--accent-hover)" }}>Stale</strong>: no commit in 2 years · a label, never a
            score term ·{" "}
            {dated ? `${n(stale)} of ${n(dated)} dated rows` : "no push dates yet"}
          </span>
          <Info id="info-formula-stale" label="About Stale and ties">
            A fresh commit shows a tool is alive, not that anyone uses it, so it adds no points. It breaks ties:
            score before rounding, then signals, latest commit, stars and name.
          </Info>
        </p>
      </Section>

      <Section n="06" title="API" lead="REST, CLI and MCP return the same ranked JSON.">
        <div style={{ display: "grid", gap: 12, gridTemplateColumns: "repeat(auto-fit, minmax(280px, 1fr))" }}>
          {(
            [
              ["REST", "GET /api/rank?component=mcp&vertical=finance\nGET /api/search?q=browser+automation"],
              ["CLI", 'npm i -g @namanparikh/armory\narmory rank --domain payments\narmory search "oauth"'],
              ["MCP", "rank_components · search_catalog"],
            ] as const
          ).map(([label, code]) => (
            <div key={label} style={{ border: "1px solid var(--line-default)", borderRadius: 14, background: "var(--bg-raise-1)", padding: "14px 16px" }}>
              <div style={{ fontSize: 10.5, textTransform: "uppercase", letterSpacing: "0.09em", color: "var(--text-muted)", fontWeight: 600, marginBottom: 8 }}>
                {label}
              </div>
              <pre style={{ margin: 0, fontFamily: "var(--font-sans), ui-monospace, Menlo, monospace", fontSize: 12, color: "var(--text-body)", whiteSpace: "pre-wrap", lineHeight: 1.6 }}>
                {code}
              </pre>
            </div>
          ))}
        </div>
        <p style={{ color: "var(--text-muted)", fontSize: 13, marginTop: 18 }}>
          Weights:{" "}
          <a href={`${REPO}/blob/main/lib/rank.mjs`} target="_blank" rel="noreferrer noopener" className="cursor-pointer text-accent-hover underline underline-offset-4">
            lib/rank.mjs
          </a>{" "}
          ·{" "}
          <a href={`${REPO}/issues/new`} target="_blank" rel="noreferrer noopener" className="cursor-pointer text-accent-hover underline underline-offset-4">
            Open Issue
          </a>
        </p>
      </Section>
    </main>
  );
}
