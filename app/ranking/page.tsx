import type { Metadata } from "next";
import Link from "next/link";
import { LiveFilters } from "@/components/ranking-filters";
import { RankingTable } from "@/components/ranking-table";
import { CAPABILITY_INFO } from "@/lib/capabilities";
import { CAPABILITY_ORDER } from "@/lib/iris";
import { ranking } from "@/lib/ranking-data";
import { gradeFor } from "@/lib/scanner/score";
import type { CapabilityId } from "@/lib/scanner/types";
import { formatDate, formatNumber } from "@/lib/site";

export const metadata: Metadata = {
  title: "MCP server ranking",
  description: "The most popular MCP servers on GitHub with a security score for each one.",
};

const PER_PAGE = 50;
const SORTS = { stars: "Most stars", high: "Highest score", low: "Lowest score" } as const;
type Sort = keyof typeof SORTS;
const GRADES = ["A", "B", "C", "D", "F"];
const BIN = 5;

export default async function RankingPage({ searchParams }: PageProps<"/ranking">) {
  const params = await searchParams;
  const one = (v: string | string[] | undefined) => (Array.isArray(v) ? v[0] : v) ?? "";
  const q = one(params.q).trim().slice(0, 100);
  const sort: Sort = Object.hasOwn(SORTS, one(params.sort)) ? (one(params.sort) as Sort) : "stars";
  const grade = GRADES.includes(one(params.grade)) ? one(params.grade) : "";
  // wallet=1 is the older form of can=wallet and still works.
  const asked = one(params.wallet) === "1" ? "wallet" : one(params.can);
  const can = asked === "wallet" || CAPABILITY_ORDER.includes(asked as CapabilityId) ? asked : "";

  const needle = q.toLowerCase();
  const all = ranking.servers.map((s, i) => ({ ...s, rank: i + 1 }));
  const matches = all
    .filter((s) => !needle || s.repo.toLowerCase().includes(needle) || s.description.toLowerCase().includes(needle))
    .filter((s) => !grade || gradeFor(s.score) === grade)
    .filter((s) => !can || s.capabilities.some((c) => c === can || (can === "wallet" && c.startsWith("wallet-"))));
  if (sort !== "stars") matches.sort((a, b) => (sort === "high" ? b.score - a.score : a.score - b.score) || a.rank - b.rank);

  const pages = Math.max(1, Math.ceil(matches.length / PER_PAGE));
  const page = Math.min(pages, Math.max(1, Math.trunc(Number(one(params.page))) || 1));
  const rows = matches.slice((page - 1) * PER_PAGE, page * PER_PAGE);
  const href = (change: Record<string, string>) => {
    const next = new URLSearchParams();
    for (const [k, v] of Object.entries({ q, sort: sort === "stars" ? "" : sort, grade, can, ...change })) if (v) next.set(k, v);
    return `/ranking${next.size ? `?${next}` : ""}`;
  };
  const filtered = Boolean(q || grade || can);
  const { noServer, tooLarge, unavailable } = ranking.skipped;

  // 20 bins of 5 points. A score of 100 belongs to the last one.
  const bins = Array.from({ length: 100 / BIN }, (_, i) => ({ from: i * BIN, count: 0, match: 0 }));
  const binOf = (score: number) => bins[Math.min(bins.length - 1, Math.floor(score / BIN))];
  for (const s of all) binOf(s.score).count++;
  for (const s of matches) binOf(s.score).match++;
  const shownBins = bins.map((b) => (filtered ? b.match : b.count));
  const highest = Math.max(1, ...shownBins);

  return (
    <div className="page">
      <div className="page-head">
        <h1>MCP server ranking</h1>
        <p className="lead">{formatNumber(ranking.servers.length)} popular servers in order of GitHub stars, scored from their public code. Updated {formatDate(ranking.generatedAt)}.</p>
      </div>

      <figure className="distribution instrument" aria-label="How many servers have each score">
        <ol>
          {bins.map((b, i) => (
            <li key={b.from} data-grade={gradeFor(b.from)} data-peak={shownBins[i] === highest || undefined} style={{ "--h": `${(shownBins[i] / highest) * 78}%` } as React.CSSProperties}>
              {shownBins[i] > 0 && <span>{shownBins[i]}</span>}
              <i style={{ blockSize: "var(--h)" }} />
              <span className="visually-hidden">servers score {b.from} to {i === bins.length - 1 ? 100 : b.from + BIN - 1}</span>
            </li>
          ))}
        </ol>
        <div className="axis" aria-hidden="true">
          {([[0, "F"], [40, "D"], [60, "C"], [75, "B"], [90, "A"]] as const).map(([at, grade]) => <span key={at} style={{ insetInlineStart: `${at}%` }}>{grade} <b>{at === 0 ? "below 40" : `from ${at}`}</b></span>)}
        </div>
      </figure>

      <LiveFilters
        values={{ q, grade, can, sort }}
        filters={
          <>
            <div className="group"><label htmlFor="q">Name or description <kbd>/</kbd></label><input className="field" id="q" name="q" type="search" defaultValue={q} data-slash autoComplete="off" /></div>
            <fieldset>
              <legend>Grade</legend>
              <div className="segments">
                {["", ...GRADES].map((g) => <label key={g}><input type="radio" name="grade" value={g} defaultChecked={grade === g} />{g || "All"}</label>)}
              </div>
            </fieldset>
            <div className="group">
              <label htmlFor="can">Permission</label>
              <select className="field" id="can" name="can" defaultValue={can}>
                <option value="">Any</option>
                <option value="wallet">Wallet access</option>
                {CAPABILITY_ORDER.map((c) => <option key={c} value={c}>{CAPABILITY_INFO[c].label}</option>)}
              </select>
            </div>
            <div className="group">
              <label htmlFor="sort">Order</label>
              <select className="field" id="sort" name="sort" defaultValue={sort}>
                {Object.entries(SORTS).map(([value, label]) => <option key={value} value={value}>{label}</option>)}
              </select>
            </div>
          </>
        }
      >
        <p className="results-line" role="status">
          <span>{filtered ? `${formatNumber(matches.length)} of ${formatNumber(all.length)} servers` : `${formatNumber(all.length)} servers`}{filtered && <> <Link href="/ranking" scroll={false}>Clear filters</Link></>}</span>
          <span>Page {page} of {pages}</span>
        </p>
        {rows.length > 0 ? (
          <RankingTable rows={rows} sort={{ by: sort, stars: href({ sort: "" }), score: href({ sort: sort === "high" ? "low" : "high" }) }} />
        ) : (
          <div className="empty">
            <h2>No server matches</h2>
            <p>The ranking covers popular servers only. You can still <Link href="/">scan any public repository</Link>, or <Link href="/ranking" scroll={false}>clear the filters</Link>.</p>
          </div>
        )}
      </LiveFilters>
      {pages > 1 && (
        <nav className="pager" aria-label="Pages">
          {page > 1 ? <Link className="button quiet" href={href({ page: page > 2 ? String(page - 1) : "" })}>Previous page</Link> : <span />}
          <span className="data">{page} / {pages}</span>
          {page < pages ? <Link className="button quiet" href={href({ page: String(page + 1) })}>Next page</Link> : <span />}
        </nav>
      )}

      <section className="after-table">
        <h2>Who is on this list</h2>
        <div>
          <p>Public repositories with the GitHub topic mcp-server that contain MCP server code. We checked {formatNumber(ranking.candidates)} repositories in star order. {formatNumber(noServer)} had no server code that we recognize, {formatNumber(tooLarge)} were too large to download in time, and {formatNumber(unavailable)} could not be downloaded.</p>
          <p>A filled square means that the code can do it. That is not a fault by itself. The ranking does not say where a leaked secret is. If you maintain a listed server, open its report for the details.</p>
        </div>
      </section>
    </div>
  );
}
