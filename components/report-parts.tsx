import { levelFor } from "@/lib/iris";
import { CATEGORY_EXPLAINED } from "@/lib/capabilities";
import type { Capability, Finding, Score } from "@/lib/scanner/types";
import { Term } from "./term";

const SEVERITY = { critical: ["Critical", 4], high: ["High", 3], medium: ["Medium", 2], low: ["Low", 1] } as const;

export function SeverityMark({ severity }: { severity: Finding["severity"] }) {
  const [label, rank] = SEVERITY[severity];
  return (
    <span className="severity" data-severity={severity}>
      <i aria-hidden="true">{[1, 2, 3, 4].map((n) => <b key={n} className={n <= rank ? "on" : undefined} />)}</i>
      {label}
    </span>
  );
}

/** One bar segment per point, so the width of each row shows the weight of the category. */
export function CategoryScores({ score, explain = false }: { score: Score; explain?: boolean }) {
  return (
    <dl className="scores">
      {score.categories.map((c) => (
        <div key={c.category} data-level={levelFor(c.score, c.max)}>
          <dt>{explain ? c.label : <Term tip={CATEGORY_EXPLAINED[c.category]}>{c.label}</Term>}</dt>
          <dd>{c.score} of {c.max}</dd>
          <span className="points" aria-hidden="true">{Array.from({ length: c.max }, (_, i) => <i key={i} className={i < c.score ? undefined : "lost"} />)}</span>
          {explain && <dd className="why">{CATEGORY_EXPLAINED[c.category]}</dd>}
        </div>
      ))}
    </dl>
  );
}

/** blobBase turns a file and line into a link. Config findings have none. */
export function FindingList({ findings, blobBase, open = false }: { findings: Finding[]; blobBase?: string; open?: boolean }) {
  return (
    <ul className="findings">
      {findings.map((f) => (
        <li key={f.rule}>
          <SeverityMark severity={f.severity} />
          <div className="finding-body">
            <h3>{f.title}</h3>
            <p>{f.detail}</p>
            <p className="fix"><strong>Fix:</strong> {f.fix}</p>
            {f.sites.length > 0 && <Places count={f.count} sites={f.sites} blobBase={blobBase} open={open} />}
          </div>
        </li>
      ))}
    </ul>
  );
}

export function Places({ count, sites, blobBase, open = false }: { count: number; sites: Capability["sites"]; blobBase?: string; open?: boolean }) {
  return (
    <details className="places" open={open}>
      <summary>{count === 1 ? "1 place" : `${count} places`}{count > sites.length ? `, first ${sites.length} shown` : ""}</summary>
      <ul className="sites">
        {sites.map((s, i) => {
          const place = `${s.file}${s.line ? `:${s.line}` : ""}`;
          const href = blobBase && `${blobBase}/${s.file.split("/").map(encodeURIComponent).join("/")}${s.line ? `#L${s.line}` : ""}`;
          return (
            <li key={`${place}-${i}`}>
              {href ? <a href={href} rel="nofollow">{place}</a> : <span>{place}</span>}
              {s.evidence && <code>{s.evidence}</code>}
            </li>
          );
        })}
      </ul>
    </details>
  );
}
