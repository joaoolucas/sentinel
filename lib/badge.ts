import type { Score } from "./scanner/types";

const FILL: Record<Score["grade"] | "none", string> = { A: "#c9f655", B: "#e8ece2", C: "#ffc247", D: "#ff8a33", F: "#ff4d36", none: "#c3c9bd" };

/** The iris at badge size: twelve fibres of uneven length on the dark half. */
const FIBRES = [2.4, 2.4, 3.8, 2.4, 2.4, 4.6, 2.4, 3.2, 2.4, 2.4, 4.2, 2.4].map((length, i) => {
  const a = (i / 12) * Math.PI * 2 - 1.3;
  const at = (r: number) => `${(12 + Math.cos(a) * r).toFixed(1)} ${(10 + Math.sin(a) * r).toFixed(1)}`;
  return `M${at(6.5)}L${at(6.5 - length)}`;
}).join("");

/** All input is a score or a fixed word, so nothing needs escaping. */
export function badgeSvg(value: string, grade: Score["grade"] | "none"): string {
  const right = 14 + value.length * 7;
  const width = 78 + right;
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="20" viewBox="0 0 ${width} 20"><title>Sentinel: ${value}</title><rect width="${width}" height="20" rx="2" fill="#0b0d0b"/><path d="M78 0h${right - 2}a2 2 0 0 1 2 2v16a2 2 0 0 1-2 2H78z" fill="${FILL[grade]}"/><path d="${FIBRES}" stroke="#c9f655" stroke-width="1.1"/><g font-family="Verdana,DejaVu Sans,sans-serif" font-size="11"><text x="23" y="14" textLength="48" fill="#fff">Sentinel</text><text x="${78 + right / 2}" y="14" text-anchor="middle" font-weight="bold" fill="#0b0d0b">${value}</text></g></svg>`;
}
