import Link from "next/link";
import { ConfigSpecimen } from "@/components/config-specimen";
import { Observatory } from "@/components/observatory";
import { RankingTable } from "@/components/ranking-table";
import { CategoryScores } from "@/components/report-parts";
import { ServerIris } from "@/components/server-iris";
import example from "@/data/example-report.json";
import { badgeSvg } from "@/lib/badge";
import { CAPABILITY_INFO } from "@/lib/capabilities";
import { toFibres } from "@/lib/iris";
import { ranking } from "@/lib/ranking-data";
import type { CapabilityId, RepoReport } from "@/lib/scanner/types";
import { formatDate, formatNumber } from "@/lib/site";

const report = example as unknown as RepoReport;

export default function Home() {
  const total = ranking.servers.length;
  const reach = (Object.keys(CAPABILITY_INFO) as CapabilityId[])
    .map((id) => ({ id, label: CAPABILITY_INFO[id].label, risk: CAPABILITY_INFO[id].risk, count: ranking.servers.filter((s) => s.capabilities.includes(id)).length }))
    .sort((a, b) => b.count - a.count);

  return (
    <>
      <Observatory fibres={toFibres(ranking.servers)} reach={reach} updated={formatDate(ranking.generatedAt)} />

      <section className="anatomy instrument">
        <div className="anatomy-iris">
          <ServerIris score={report.score} />
          <p className="small soft"><Link href={`/r/${report.repo}`} prefetch={false}>{report.repo}</Link>, scanned {formatDate(report.scannedAt)}</p>
        </div>
        <div className="anatomy-text">
          <h2>One tick, one point</h2>
          <p className="lead">Every server starts with 100. Each finding removes points from its category and leaves a gap in the iris. A leaked live credential limits the total to 40, however clean the rest is.</p>
          <CategoryScores score={report.score} explain />
          <p><Link href="/methodology">Read the method and try the scoring yourself</Link></p>
        </div>
      </section>

      <section className="band">
        <div className="band-head">
          <h2>The most starred servers</h2>
          <p>{formatNumber(total)} servers with a score for each one. <Link href="/ranking">Search the full ranking</Link></p>
        </div>
        <RankingTable rows={ranking.servers.slice(0, 8).map((s, i) => ({ ...s, rank: i + 1 }))} />
      </section>

      <section className="config-band instrument">
        <div>
          <h2>Check the config you already run</h2>
          <p className="lead">Paste your MCP config to find keys in plain text, unpinned packages, wallet access and tools that run without asking. The check runs in your browser and the file never leaves it.</p>
          <Link className="button" href="/config">Check a config</Link>
        </div>
        <ConfigSpecimen />
      </section>

      <section className="closing">
        <div>
          <h2>What a scan cannot tell you</h2>
          <p>Sentinel matches patterns in public code. It does not run the server, so it can miss a problem or report one that is harmless in context. A high score means that these checks found little. It is not proof that a server is safe.</p>
        </div>
        <div>
          <h2>Show the score in your README</h2>
          <span className="badge-art" role="img" aria-label={`Sentinel badge with a score of ${report.score.total}`} dangerouslySetInnerHTML={{ __html: badgeSvg(String(report.score.total), report.score.grade) }} />
          <p>Every report has a badge that links back to it and changes when the repository is scanned again.</p>
        </div>
      </section>
    </>
  );
}
