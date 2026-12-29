/**
 * Builds data/ranking.json: the 1,000 most-starred public repositories that carry the
 * GitHub topic "mcp-server" and contain MCP server code.
 *
 *   GITHUB_TOKEN=... pnpm ranking [--limit 1000] [--workers 4] [--out data/ranking.json]
 *
 * For a quick trial, --max-stars 300 starts further down the list, where repositories are small.
 * --reports file.jsonl also saves every full report, to audit the rules. Do not publish that file.
 */
import { fork, type ChildProcess } from "node:child_process";
import { appendFileSync, existsSync, readFileSync, renameSync, writeFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import type { Ranking, RankingEntry } from "../lib/ranking";
import { ScanError } from "../lib/scanner/github";
import { scanRepo } from "../lib/scanner/index";
import type { Category, RepoReport, Severity } from "../lib/scanner/types";

interface Candidate {
  repo: string;
  stars: number;
  description: string;
  language: string | null;
}
type Outcome =
  | { repo: string; ok: true; isMcpServer: boolean; report: RepoReport; entry: Omit<RankingEntry, "stars" | "description" | "language" | "change"> }
  | { repo: string; ok: false; code: string };

const PER_WORKER = 5;

if (process.send) runWorker();
else await main();

function runWorker() {
  process.on("disconnect", () => process.exit());
  process.on("message", async (repo: string) => {
    const [owner, name] = repo.split("/");
    let outcome: Outcome;
    try {
      const report = await scanRepo(owner, name);
      // Without the advisory database the score would look better than it is.
      if (!report.dependencies.available) throw new ScanError("unavailable", "OSV unavailable");
      outcome = { repo, ok: true, isMcpServer: report.isMcpServer, report, entry: toEntry(report) };
    } catch (e) {
      outcome = { repo, ok: false, code: e instanceof ScanError ? e.code : "unavailable" };
    }
    process.send!(outcome);
  });
}

function toEntry(r: RepoReport) {
  const findings: Record<Severity, number> = { critical: 0, high: 0, medium: 0, low: 0 };
  for (const f of r.findings) findings[f.severity]++;
  return {
    repo: r.repo,
    commit: r.commit,
    score: r.score.total,
    categories: Object.fromEntries(r.score.categories.map((c) => [c.category, c.score])) as Record<Category, number>,
    capabilities: r.capabilities.map((c) => c.id),
    findings,
  };
}

async function main() {
  const limit = Number(option("limit") ?? 1000);
  const workers = Number(option("workers") ?? 4);
  const out = option("out") ?? "data/ranking.json";
  const token = process.env.GITHUB_TOKEN;
  if (!token) throw new Error("Set GITHUB_TOKEN. It only needs read access to public repositories.");

  const previous: Ranking | null = existsSync(out) ? JSON.parse(readFileSync(out, "utf8")) : null;
  const before = new Map(previous?.servers.map((s) => [s.repo, s]));

  const candidates = await findCandidates(token, Math.ceil(limit * 2.2));
  console.log(`${candidates.length} candidates`);

  const outcomes = await scanAll(candidates, limit, workers);
  const skipped = { noServer: 0, tooLarge: 0, unavailable: 0 };
  const servers: RankingEntry[] = [];
  let considered = 0;

  for (const c of candidates) {
    if (servers.length === limit) break;
    const o = outcomes.get(c.repo);
    if (!o) continue;
    considered++;
    const old = before.get(c.repo);
    const info = { stars: c.stars, description: c.description, language: c.language };
    if (o.ok && o.isMcpServer) servers.push({ ...o.entry, ...info, change: old ? o.entry.score - old.score : null });
    else if (o.ok) skipped.noServer++;
    else if (o.code === "too-large") skipped.tooLarge++;
    // A network problem should not drop a server from the list, so keep yesterday's result.
    else if (old) servers.push({ ...old, ...info, change: 0 });
    else skipped.unavailable++;
  }

  console.log(`${servers.length} ranked, skipped ${JSON.stringify(skipped)}`);
  if (servers.length < limit * 0.8) throw new Error("Too few servers were scanned. The existing ranking was left unchanged.");

  const ranking: Ranking = { generatedAt: new Date().toISOString(), candidates: considered, skipped, servers };
  // One server per line keeps the daily git diff readable.
  const { servers: rows, ...head } = ranking;
  const json = `${JSON.stringify(head).slice(0, -1)},"servers":[\n${rows.map((r) => JSON.stringify(r)).join(",\n")}\n]}\n`;
  writeFileSync(`${out}.tmp`, json);
  renameSync(`${out}.tmp`, out);
  console.log(`Wrote ${out}`);
}

function option(name: string): string | undefined {
  const i = process.argv.indexOf(`--${name}`);
  return i > 0 ? process.argv[i + 1] : undefined;
}

/** GitHub search returns at most 1,000 results per query, so continue below the last star count. */
async function findCandidates(token: string, wanted: number): Promise<Candidate[]> {
  const found = new Map<string, Candidate>();
  let ceiling = option("max-stars") ? ` stars:<=${option("max-stars")}` : "";
  while (found.size < wanted) {
    const sizeBefore = found.size;
    let last = 0;
    for (let page = 1; page <= 10 && found.size < wanted; page++) {
      const q = encodeURIComponent(`topic:mcp-server archived:false${ceiling}`);
      const items = await search(`https://api.github.com/search/repositories?q=${q}&sort=stars&order=desc&per_page=100&page=${page}`, token);
      for (const r of items) {
        found.set(r.full_name, { repo: r.full_name, stars: r.stargazers_count, description: (r.description ?? "").slice(0, 160), language: r.language });
        last = r.stargazers_count;
      }
      if (items.length < 100) break;
    }
    if (found.size === sizeBefore) break;
    ceiling = ` stars:<=${last}`;
  }
  return [...found.values()].sort((a, b) => b.stars - a.stars).slice(0, wanted);
}

interface SearchItem {
  full_name: string;
  stargazers_count: number;
  description: string | null;
  language: string | null;
}

async function search(url: string, token: string): Promise<SearchItem[]> {
  for (let attempt = 0; ; attempt++) {
    const res = await fetch(url, { headers: { authorization: `Bearer ${token}`, accept: "application/vnd.github+json", "user-agent": "sentinel-ranking" } });
    if (res.ok) return (await res.json()).items;
    if (attempt === 4 || (res.status !== 403 && res.status !== 429 && res.status < 500)) throw new Error(`GitHub search answered ${res.status}`);
    const reset = Number(res.headers.get("x-ratelimit-reset")) * 1000 - Date.now();
    await new Promise((r) => setTimeout(r, Math.min(Math.max(reset, 5_000), 65_000)));
  }
}

/** Scans in star order and stops once enough servers are confirmed. */
function scanAll(candidates: Candidate[], limit: number, workerCount: number): Promise<Map<string, Outcome>> {
  const outcomes = new Map<string, Outcome>();
  const queue = [...candidates];
  let confirmed = 0;

  return new Promise((resolve) => {
    let alive = 0;
    const start = () => {
      const child: ChildProcess = fork(fileURLToPath(import.meta.url), [], { execArgv: [...process.execArgv, "--max-old-space-size=2048"] });
      const active = new Set<string>();
      alive++;
      const feed = () => {
        while (active.size < PER_WORKER && queue.length > 0 && confirmed < limit) {
          const { repo } = queue.shift()!;
          active.add(repo);
          child.send(repo);
        }
        if (active.size === 0) child.kill();
      };
      child.on("message", (o: Outcome) => {
        active.delete(o.repo);
        outcomes.set(o.repo, o);
        const reports = option("reports");
        if (o.ok && reports) appendFileSync(reports, `${JSON.stringify(o.report)}\n`);
        if (o.ok && o.isMcpServer) confirmed++;
        if (outcomes.size % 50 === 0) console.log(`${outcomes.size} scanned, ${confirmed} servers`);
        feed();
      });
      child.on("exit", () => {
        alive--;
        // A crash loses only the repositories in progress.
        for (const repo of active) outcomes.set(repo, { repo, ok: false, code: "unavailable" });
        if (active.size > 0 && queue.length > 0 && confirmed < limit) start();
        if (alive === 0) resolve(outcomes);
      });
      feed();
    };
    for (let i = 0; i < workerCount; i++) start();
  });
}
