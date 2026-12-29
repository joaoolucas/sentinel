import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { connection } from "next/server";
import { Suspense, ViewTransition } from "react";
import { CopyButton } from "@/components/copy-button";
import { FindingsPanel } from "@/components/findings-panel";
import { CategoryScores, Places, SeverityMark } from "@/components/report-parts";
import { ScanForm } from "@/components/scan-form";
import { ScanningIris } from "@/components/scanning";
import { ServerIris } from "@/components/server-iris";
import { badgeSvg } from "@/lib/badge";
import { cachedScan } from "@/lib/cached-scan";
import { CAPABILITY_INFO } from "@/lib/capabilities";
import { ranking } from "@/lib/ranking-data";
import { ScanError } from "@/lib/scanner/github";
import { parseRepo } from "@/lib/scanner/repo";
import type { RepoReport } from "@/lib/scanner/types";
import { formatDate, formatNumber, SITE_URL } from "@/lib/site";

export const maxDuration = 120;

type Props = PageProps<"/r/[owner]/[repo]">;

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { owner, repo } = await params;
  return { title: `${owner}/${repo}`, description: `Security report for ${owner}/${repo}.` };
}

export default async function ReportPage({ params }: Props) {
  const { owner, repo } = await params;
  if (!parseRepo(`${owner}/${repo}`)) notFound();
  return (
    <div className="page">
      <div className="report-head">
        <h1><a href={`https://github.com/${owner}/${repo}`}><span className="owner">{owner}/</span><wbr />{repo}</a></h1>
      </div>
      <Suspense fallback={<ViewTransition default="none" exit="report-swap"><Scanning /></ViewTransition>}>
        <ViewTransition default="none" enter="report-swap"><Report owner={owner} repo={repo} /></ViewTransition>
      </Suspense>
    </div>
  );
}

function Scanning() {
  return (
    <div className="report-top">
      <ViewTransition name="iris" share="iris-share" default="none"><ScanningIris /></ViewTransition>
      <div className="scan-status">
        <h2>Reading the source code</h2>
        <p className="lead" role="status">Most scans take a few seconds. A large repository can take up to a minute.</p>
        <ul className="scan-does">
          <li>Download the default branch from GitHub into memory</li>
          <li>Search every file for keys and tokens</li>
          <li>Find what the code can access, and how it handles wallets</li>
          <li>Look up direct dependencies in the OSV database</li>
        </ul>
      </div>
    </div>
  );
}

/** Where this score falls among the ranked servers, in bins of 5 points. */
function Standing({ score }: { score: number }) {
  const total = ranking.servers.length;
  const bins = Array.from({ length: 20 }, () => 0);
  const binOf = (n: number) => Math.min(19, Math.floor(n / 5));
  for (const s of ranking.servers) bins[binOf(s.score)]++;
  const highest = Math.max(...bins);
  const lower = ranking.servers.filter((s) => s.score < score).length;
  return (
    <div className="standing">
      <div className="standing-scale" aria-hidden="true">
        {bins.map((n, i) => <i key={i} className={i === binOf(score) ? "here" : undefined} style={{ blockSize: `${Math.max(n ? 6 : 2, (n / highest) * 100)}%` }} />)}
      </div>
      <p className="small soft">Scores higher than {formatNumber(lower)} of the {formatNumber(total)} servers in the <Link href="/ranking">ranking</Link>.</p>
    </div>
  );
}

async function Report({ owner, repo }: { owner: string; repo: string }) {
  await connection();
  let r: RepoReport;
  try {
    r = await cachedScan(owner, repo);
  } catch (e) {
    const known = e instanceof ScanError;
    if (!known) console.error("Scan failed", e);
    return (
      <div className="failed">
        <h2>No report for this address</h2>
        <p className="lead">{known ? e.message : "The scan stopped because of an error on our side. Try again in a minute."}</p>
        <ScanForm />
      </div>
    );
  }

  const blobBase = `https://github.com/${owner}/${repo}/blob/${r.commit ?? "HEAD"}`;
  // Vulnerable packages have their own table, so they are not repeated as findings.
  const own = r.findings.filter((f) => f.category !== "dependencies" || !f.rule.startsWith("vulnerable-"));
  const deps = r.dependencies;
  const unresolved = deps.direct - deps.checked;
  const markdown = `[![Sentinel score](${SITE_URL}/badge/${owner}/${repo})](${SITE_URL}/r/${owner}/${repo})`;

  return (
    <div>
      <div className="report-top">
        <ViewTransition name="iris" share="iris-share" default="none"><ServerIris score={r.score} reveal /></ViewTransition>
        <div className="report-facts">
          <p className="data soft">Scanned {formatDate(r.scannedAt)}{r.commit && <> at commit <a href={`https://github.com/${owner}/${repo}/commit/${r.commit}`}>{r.commit.slice(0, 7)}</a></>}, {formatNumber(r.filesScanned)} files read</p>
          {!r.isMcpServer && <p className="notice">No MCP server code was recognized here. The checks still ran, but the repository may be a client, a library or something else.</p>}
          {r.truncated && <p className="notice">This repository has more code than one scan reads, so part of it was not checked.</p>}
          {r.score.cappedBy && <p className="notice">One {r.score.cappedBy}-severity finding limits the total to {r.score.total}, although the categories add up to more.</p>}
          <CategoryScores score={r.score} />
          <Standing score={r.score.total} />
        </div>
      </div>

      <div className="report-body">
        <nav className="report-nav" aria-label="Report sections">
          <a href="#findings">Findings <span className="data">{own.length}</span></a>
          <a href="#permissions">Permissions <span className="data">{r.capabilities.length}</span></a>
          <a href="#dependencies">Dependencies <span className="data">{deps.vulnerable.length}</span></a>
          <a href="#badge">Badge</a>
        </nav>
        <div className="report-sections">
          <section id="findings">
            <h2>Findings and fixes</h2>
            {own.length > 0 ? <FindingsPanel findings={own} blobBase={blobBase} /> : <p>These checks found nothing in the code. That is not proof that it is safe. <Link href="/methodology#limits">See what a scan can miss</Link>.</p>}
          </section>

          <section id="permissions">
            <h2>Permissions</h2>
            <p>What the code can do. A permission is not a fault, but anyone who takes over the agent gets all of them.</p>
            {r.capabilities.length > 0 ? (
              <ul className="permissions">
                {r.capabilities.map((c) => (
                  <li key={c.id}>
                    <h3>{CAPABILITY_INFO[c.id].label}</h3>
                    <p>{CAPABILITY_INFO[c.id].risk}</p>
                    <Places count={c.count} sites={c.sites} blobBase={blobBase} />
                  </li>
                ))}
              </ul>
            ) : <p>None of the permissions that Sentinel looks for were found.</p>}
            {r.envVars.length > 0 && <p>Credentials it asks for: {r.envVars.map((v, i) => <span key={v}>{i > 0 && ", "}<code>{v}</code></span>)}</p>}
          </section>

          <section id="dependencies">
            <h2>Dependencies</h2>
            <p>
              {!deps.available
                ? "The vulnerability database did not answer, so dependencies were not checked and are not in the score."
                : deps.direct === 0
                  ? "No runtime dependencies were found in a manifest that Sentinel reads."
                  : `${deps.checked} of ${deps.direct} direct dependencies were checked against OSV.${unresolved > 0 ? ` The other ${unresolved} have no exact version in the repository.` : ""}${deps.vulnerable.length === 0 && deps.checked > 0 ? " None has a published vulnerability." : ""}`}
            </p>
            {deps.vulnerable.length > 0 && (
              <div className="scroll">
                <table className="deps stack">
                  <thead><tr><th scope="col">Package</th><th scope="col">Published severity</th><th scope="col">Advisories</th></tr></thead>
                  <tbody>
                    {deps.vulnerable.map((p) => (
                      <tr key={`${p.ecosystem}-${p.name}`}>
                        <th scope="row">{p.name}<span>{p.versions.join(", ")}</span></th>
                        <td><SeverityMark severity={p.severity} /></td>
                        <td>
                          <ul className="advisories">
                            {p.advisories.slice(0, 4).map((a) => (
                              <li key={a.id}><a href={`https://osv.dev/vulnerability/${a.id}`}>{a.id}</a> {a.summary}{a.fixed && ` (fixed in ${a.fixed})`}</li>
                            ))}
                            {p.advisories.length > 4 && <li>and {p.advisories.length - 4} more</li>}
                          </ul>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </section>

          <section id="badge">
            <h2>Badge</h2>
            <p>Add this line to the README. GitHub shows the score and links to this report.</p>
            <div className="badge-line">
              <span role="img" aria-label={`Sentinel badge with a score of ${r.score.total}`} dangerouslySetInnerHTML={{ __html: badgeSvg(String(r.score.total), r.score.grade) }} />
              <code className="snippet">{markdown}</code>
              <CopyButton text={markdown} label="Copy Markdown" />
            </div>
          </section>
        </div>
      </div>
    </div>
  );
}
