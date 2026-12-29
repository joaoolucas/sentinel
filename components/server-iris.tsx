import { CATEGORY_MAX } from "@/lib/scanner/score";
import { CATEGORY_ORDER, levelFor, serverIrisPaths } from "@/lib/iris";
import type { Category, Score } from "@/lib/scanner/types";

/** 100 ticks, one per point. A lost point leaves a short coloured stub. */
export function ServerIris({ score, caption, reveal = false }: { score: Score; caption?: string; reveal?: boolean }) {
  return (
    <div className="iris" data-reveal={reveal || undefined}>
      <svg viewBox="-100 -100 200 200" role="img" aria-label={`${score.total} of 100 points. ${score.categories.map((c) => `${c.label} ${c.score} of ${c.max}`).join(", ")}.`}>
        <circle r="100" className="iris-disc" />
        <g className="iris-ticks">
          {serverIrisPaths(score).map((c) => (
            <g key={c.category} data-level={c.level} data-category={c.category}>
              <path d={c.kept} className="tick-kept" />
              <path d={c.lost} className="tick-lost" />
            </g>
          ))}
        </g>
      </svg>
      <p className="iris-pupil" data-grade={score.grade}>
        <span className="iris-score">{score.total}</span>
        <span className="iris-grade">Grade {score.grade}</span>
        {caption && <span className="iris-caption">{caption}</span>}
      </p>
    </div>
  );
}

/** The same shape at row size: four arcs, each as long as the points kept. */
export function MiniIris({ categories }: { categories: Record<Category, number> }) {
  const arcs = CATEGORY_ORDER.map((c, i) => {
    const max = CATEGORY_MAX[c];
    const start = CATEGORY_ORDER.slice(0, i).reduce((n, k) => n + CATEGORY_MAX[k], 0);
    const kept = Math.max(0, (categories[c] / max) * (max - 4));
    return { c, max, start, kept, level: levelFor(categories[c], max) };
  });
  return (
    <svg className="mini-iris" viewBox="-20 -20 40 40" aria-hidden="true">
      <circle r="20" className="iris-disc" />
      <g transform="rotate(-90)" fill="none" strokeWidth="5">
        {arcs.map((a) => (
          <g key={a.c} data-level={a.level}>
            <circle r="13" pathLength="100" className="arc-track" strokeDasharray={`${a.max - 4} 100`} strokeDashoffset={-(a.start + 2)} />
            {a.kept > 0 && <circle r="13" pathLength="100" className="arc-kept" strokeDasharray={`${a.kept} 100`} strokeDashoffset={-(a.start + 2)} />}
          </g>
        ))}
      </g>
    </svg>
  );
}

/** Brand mark: the iris reduced to 16 fibres of uneven length. */
const MARK_FIBRES = [5, 5, 8, 5, 5, 11, 5, 5, 5, 7, 5, 5, 9, 5, 5, 6];
export function Mark() {
  return (
    <svg className="mark" viewBox="-20 -20 40 40" aria-hidden="true">
      <circle r="20" />
      <path d={MARK_FIBRES.map((l, i) => {
        const a = (i / 16) * Math.PI * 2 - Math.PI / 2 + 0.2;
        const p = (r: number) => `${(Math.cos(a) * r).toFixed(2)} ${(Math.sin(a) * r).toFixed(2)}`;
        return `M${p(17)}L${p(17 - l)}`;
      }).join("")} />
    </svg>
  );
}
