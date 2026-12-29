import Link from "next/link";
import { CAPABILITY_INFO } from "@/lib/capabilities";
import { CAPABILITY_ORDER } from "@/lib/iris";
import type { RankingEntry } from "@/lib/ranking";
import { gradeFor } from "@/lib/scanner/score";
import { formatNumber } from "@/lib/site";
import { MiniIris } from "./server-iris";
import { Term } from "./term";

type Row = RankingEntry & { rank: number };

/** Repository descriptions often start with emoji, which add noise to a dense table. */
const plain = (text: string) => text.replace(/[\p{Emoji_Presentation}\p{Regional_Indicator}\u200d\ufe0f]|\p{Extended_Pictographic}\ufe0f/gu, "").replace(/\s+/g, " ").trim();

/** Sort links are optional, so the home page can show the same table without them. */
export function RankingTable({ rows, sort }: { rows: Row[]; sort?: { by: string; stars: string; score: string } }) {
  return (
    <table className="ranking">
      <thead>
        <tr>
          <th scope="col" className="num rank">No.</th>
          <th scope="col" className="glyph"><span className="visually-hidden">Iris</span></th>
          <th scope="col">Server</th>
          {CAPABILITY_ORDER.map((c) => <th key={c} scope="col" className="cap"><Term end tip={<><strong>{CAPABILITY_INFO[c].label}.</strong> {CAPABILITY_INFO[c].risk}</>}><span>{CAPABILITY_INFO[c].short}</span></Term></th>)}
          <th scope="col" className="num stars" aria-sort={sort?.by === "stars" ? "descending" : undefined}>{sort ? <Link href={sort.stars} scroll={false}>Stars{sort.by === "stars" && " ↓"}</Link> : "Stars"}</th>
          <th scope="col" className="num total" aria-sort={sort?.by === "high" ? "descending" : sort?.by === "low" ? "ascending" : undefined}>{sort ? <Link href={sort.score} scroll={false}>Score{sort.by === "high" ? " ↓" : sort.by === "low" ? " ↑" : ""}</Link> : "Score"}</th>
        </tr>
      </thead>
      <tbody>
        {rows.map((s) => {
          const grade = gradeFor(s.score);
          const [owner, name] = s.repo.split("/");
          const has = CAPABILITY_ORDER.filter((c) => s.capabilities.includes(c));
          return (
            <tr key={s.repo}>
              <td className="num rank">{s.rank}</td>
              <td className="glyph"><MiniIris categories={s.categories} /></td>
              <th scope="row" className="server">
                <Link href={`/r/${s.repo}`} prefetch={false}><span className="owner">{owner}/</span>{name}</Link>
                {s.description && <span className="description" title={plain(s.description)}>{plain(s.description)}</span>}
              </th>
              {CAPABILITY_ORDER.map((c) => {
                const yes = s.capabilities.includes(c);
                return <td key={c} className="cap"><i className={yes ? (c.startsWith("wallet") ? "has key" : "has") : undefined} aria-hidden="true" /><span className="visually-hidden">{yes ? "Yes" : "No"}</span></td>;
              })}
              <td className="num stars">{formatNumber(s.stars)}</td>
              <td className="num total" data-grade={grade}>
                <strong>{s.score}</strong> <span className="grade">{grade}</span>
                {!!s.change && <span className="change">{s.change > 0 ? `up ${s.change}` : `down ${-s.change}`}</span>}
              </td>
              <td className="cap-list">{has.map((c) => CAPABILITY_INFO[c].short).join(", ") || "No permissions found"}</td>
            </tr>
          );
        })}
      </tbody>
    </table>
  );
}
