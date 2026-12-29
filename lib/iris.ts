import type { RankingEntry } from "./ranking";
import type { CapabilityId, Category, Score } from "./scanner/types";
import { CATEGORY_MAX, gradeFor } from "./scanner/score";

/**
 * The iris is Sentinel's chart and its mark.
 * Survey iris: one fibre per ranked server. It starts at the rim and grows inwards by the points lost.
 * Server iris: 100 ticks, one per point, in four arcs sized by category weight.
 * Everything here is pure, so the canvas, the SVGs and the share images draw the same thing.
 */

export const CAPABILITY_ORDER: CapabilityId[] = ["wallet-key", "wallet-sign", "eval", "shell", "fs-write", "network", "listen", "fs-read"];

/** Sectors go from most to least sensitive. A server sits in the first one that applies. */
export const SECTORS: { label: string; caps: CapabilityId[] }[] = [
  { label: "Wallet", caps: ["wallet-key", "wallet-sign"] },
  { label: "Generated code", caps: ["eval"] },
  { label: "Shell", caps: ["shell"] },
  { label: "Write files", caps: ["fs-write"] },
  { label: "Network", caps: ["network", "listen"] },
  { label: "Read files", caps: ["fs-read"] },
  { label: "None found", caps: [] },
];

/** Compact on purpose: this list is sent to the browser. */
export interface Fibre {
  repo: string;
  rank: number;
  score: number;
  stars: number;
  sector: number;
  /** Bit i is set when the server has CAPABILITY_ORDER[i]. */
  caps: number;
}

export const capabilityBit = (id: CapabilityId) => 1 << CAPABILITY_ORDER.indexOf(id);

export function toFibres(servers: RankingEntry[]): Fibre[] {
  return servers
    .map((s, i) => ({
      repo: s.repo,
      rank: i + 1,
      score: s.score,
      stars: s.stars,
      sector: SECTORS.findIndex((x) => x.caps.length === 0 || x.caps.some((c) => s.capabilities.includes(c))),
      caps: s.capabilities.reduce((n, c) => n | capabilityBit(c), 0),
    }))
    .sort((a, b) => a.sector - b.sector || a.rank - b.rank);
}

export interface Layout {
  /** Angle of each fibre in radians, ascending. */
  angles: number[];
  sectors: { label: string; from: number; to: number; count: number }[];
}

const TAU = Math.PI * 2;

export function layoutFibres(fibres: Fibre[], gap = 0.035): Layout {
  const groups = SECTORS.map((s, i) => ({ label: s.label, count: fibres.filter((f) => f.sector === i).length })).filter((g) => g.count > 0);
  const step = (TAU - gap * groups.length) / Math.max(1, fibres.length);
  const angles: number[] = [];
  const sectors: Layout["sectors"] = [];
  let a = 0;
  for (const g of groups) {
    const from = a;
    for (let i = 0; i < g.count; i++) angles.push(a + step * (i + 0.5));
    a += step * g.count;
    sectors.push({ ...g, from, to: a });
    a += gap;
  }
  return { angles, sectors };
}

/** The pupil holds the readout, so a score of 0 ends at its edge. */
export const PUPIL = 0.34;
export const radiusFor = (score: number) => PUPIL + (1 - PUPIL) * (score / 100);
/** Area grows with the logarithm of the star count, like magnitudes in a star atlas. */
export const tipRadius = (stars: number) => 0.7 + Math.max(0, Math.log10(Math.max(1, stars)) - 2) * 1.15;

export const TONE = { A: "#c9f655", B: "#e8ece2", C: "#ffc247", D: "#ff8a33", F: "#ff4d36" } as const;
export const toneFor = (score: number) => TONE[gradeFor(score)];

export const CATEGORY_ORDER = Object.keys(CATEGORY_MAX) as Category[];
export type Level = "full" | "part" | "low";
export const levelFor = (score: number, max: number): Level => (score >= max ? "full" : score / max >= 0.5 ? "part" : "low");

const f = (n: number) => n.toFixed(2);
function tick(index: number, inner: number, outer: number) {
  // Tick 0 starts just right of the top. Each category is separated by a slightly wider gap.
  const a = (index / 100) * TAU - Math.PI / 2;
  const [c, s] = [Math.cos(a), Math.sin(a)];
  return `M${f(c * inner)} ${f(s * inner)}L${f(c * outer)} ${f(s * outer)}`;
}

/** Path data for a 200 x 200 view box centred on 0,0. */
export function serverIrisPaths(score: Score) {
  let start = 0;
  return score.categories.map((c) => {
    const kept: string[] = [];
    const lost: string[] = [];
    for (let i = 0; i < c.max; i++) {
      // Leave half a tick free at both ends of the arc.
      const at = start + 0.9 + (i / (c.max - 1)) * (c.max - 1.8);
      if (i < c.score) kept.push(tick(at, 66, 92));
      else lost.push(tick(at, 66, 71));
    }
    const middle = ((start + c.max / 2) / 100) * TAU - Math.PI / 2;
    start += c.max;
    return { category: c.category, label: c.label, score: c.score, max: c.max, level: levelFor(c.score, c.max), kept: kept.join(""), lost: lost.join(""), middle };
  });
}
