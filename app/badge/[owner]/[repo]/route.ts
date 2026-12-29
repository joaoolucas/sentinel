import { after } from "next/server";
import { badgeSvg } from "@/lib/badge";
import { cachedScan } from "@/lib/cached-scan";
import { parseRepo } from "@/lib/scanner/repo";
import type { RepoReport } from "@/lib/scanner/types";

export const maxDuration = 120;

/** GitHub's image proxy gives up after a few seconds, so answer early and let the scan finish. */
const WAIT_MS = 3500;

export async function GET(_: Request, { params }: RouteContext<"/badge/[owner]/[repo]">) {
  const { owner, repo } = await params;
  const parsed = parseRepo(`${owner}/${repo.replace(/\.svg$/, "")}`);
  if (!parsed) return svg(badgeSvg("unknown", "none"), 3600);

  const scan: Promise<RepoReport | "failed"> = cachedScan(parsed.owner, parsed.name).catch(() => "failed" as const);
  after(() => scan.then(() => undefined));
  const result = await Promise.race([scan, new Promise<"waiting">((r) => setTimeout(r, WAIT_MS, "waiting"))]);

  if (result === "waiting") return svg(badgeSvg("scanning", "none"), 30);
  if (result === "failed") return svg(badgeSvg("unknown", "none"), 300);
  return svg(badgeSvg(String(result.score.total), result.score.grade), 3600);
}

const svg = (body: string, maxAge: number) =>
  new Response(body, {
    headers: {
      "content-type": "image/svg+xml; charset=utf-8",
      "cache-control": `public, max-age=${Math.min(maxAge, 300)}, s-maxage=${maxAge}`,
    },
  });
