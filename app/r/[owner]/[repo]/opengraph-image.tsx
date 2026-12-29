import { ImageResponse } from "next/og";
import { serverIrisPaths, toneFor } from "@/lib/iris";
import { ranking } from "@/lib/ranking-data";
import { CATEGORY_LABEL, CATEGORY_MAX, gradeFor, scoreFindings } from "@/lib/scanner/score";
import type { Category, Score } from "@/lib/scanner/types";

export const alt = "Sentinel security report";
export const size = { width: 1200, height: 630 };
export const contentType = "image/png";

const KEPT = { full: "#c9f655", part: "#e8ece2", low: "#e8ece2" };
const LOST = { full: "#ffc247", part: "#ffc247", low: "#ff4d36" };

/** Uses ranking data only. A link preview must never start a scan. */
export default async function Image({ params }: { params: Promise<{ owner: string; repo: string }> }) {
  const { owner, repo } = await params;
  const name = `${owner}/${repo}`.toLowerCase();
  const entry = ranking.servers.find((s) => s.repo.toLowerCase() === name);
  const score: Score = entry
    ? { total: entry.score, grade: gradeFor(entry.score), categories: (Object.keys(CATEGORY_MAX) as Category[]).map((c) => ({ category: c, label: CATEGORY_LABEL[c], score: entry.categories[c], max: CATEGORY_MAX[c] })) }
    : scoreFindings([]);
  const paths = serverIrisPaths(score);

  return new ImageResponse(
    (
      <div style={{ width: "100%", height: "100%", display: "flex", background: "#dee2d9", color: "#0b0d0b" }}>
        <div style={{ display: "flex", flexDirection: "column", justifyContent: "space-between", width: 610, padding: "56px 0 56px 60px" }}>
          <div style={{ display: "flex", fontSize: 34, fontWeight: 700, letterSpacing: -1 }}>Sentinel</div>
          <div style={{ display: "flex", flexDirection: "column" }}>
            <div style={{ display: "flex", fontSize: 40, color: "#4b534a", letterSpacing: -1 }}>{owner}/</div>
            <div style={{ display: "flex", fontSize: repo.length > 22 ? 52 : 72, lineHeight: 1.04, fontWeight: 700, letterSpacing: -3, wordBreak: "break-all" }}>{repo}</div>
          </div>
          <div style={{ display: "flex", fontSize: 28, color: "#4b534a" }}>{entry ? "What this MCP server can access, leak or spend" : "Open the report to scan this repository"}</div>
        </div>
        <div style={{ position: "absolute", left: 640, top: -35, width: 700, height: 700, display: "flex", alignItems: "center", justifyContent: "center" }}>
          <svg width="700" height="700" viewBox="-100 -100 200 200" style={{ position: "absolute", top: 0, left: 0 }}>
            <circle r="100" fill="#0b0d0b" />
            {paths.map((p) => <path key={p.category} d={p.kept} stroke={entry ? KEPT[p.level] : "#4b534a"} strokeWidth="1.25" />)}
            {paths.map((p) => p.lost && <path key={`${p.category}-lost`} d={p.lost} stroke={LOST[p.level]} strokeWidth="1.25" />)}
          </svg>
          {entry && (
            <div style={{ display: "flex", flexDirection: "column", alignItems: "center", color: toneFor(entry.score) }}>
              <div style={{ display: "flex", fontSize: 190, lineHeight: 0.95, fontWeight: 700, letterSpacing: -10 }}>{entry.score}</div>
              <div style={{ display: "flex", fontSize: 30 }}>Grade {score.grade}</div>
            </div>
          )}
        </div>
      </div>
    ),
    size,
  );
}
