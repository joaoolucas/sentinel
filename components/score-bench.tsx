"use client";

import { useState } from "react";
import { CATEGORY_ORDER } from "@/lib/iris";
import { CATEGORY_LABEL, scoreFindings, SEVERITY_ORDER } from "@/lib/scanner/score";
import type { Category, Finding, Severity } from "@/lib/scanner/types";
import { ServerIris } from "./server-iris";

const NAME: Record<Severity, string> = { critical: "Critical", high: "High", medium: "Medium", low: "Low" };

/** Uses the same scoring function as a real scan. */
export function ScoreBench() {
  const [on, setOn] = useState<string[]>(["permissions-medium", "dependencies-low"]);
  const findings = on.map((key): Finding => {
    const [category, severity] = key.split("-") as [Category, Severity];
    return { rule: key, category, severity, title: "", detail: "", fix: "", sites: [], count: 1 };
  });
  const score = scoreFindings(findings);

  return (
    <div className="bench instrument">
      <ServerIris score={score} />
      <div>
        <table>
          <caption className="visually-hidden">Add one finding of each severity to see how the score changes</caption>
          <thead><tr><th scope="col">Add a finding</th>{SEVERITY_ORDER.map((s) => <th key={s} scope="col">{NAME[s]}</th>)}</tr></thead>
          <tbody>
            {CATEGORY_ORDER.map((c) => (
              <tr key={c}>
                <th scope="row">{CATEGORY_LABEL[c]}</th>
                {SEVERITY_ORDER.map((s) => {
                  const key = `${c}-${s}`;
                  return (
                    <td key={s}><label>
                      <span className="visually-hidden">{NAME[s]} finding in {CATEGORY_LABEL[c]}</span>
                      <input type="checkbox" data-severity={s} checked={on.includes(key)} onChange={() => setOn(on.includes(key) ? on.filter((k) => k !== key) : [...on, key])} />
                    </label></td>
                  );
                })}
              </tr>
            ))}
          </tbody>
        </table>
        <p className="small soft" role="status" style={{ marginBlockStart: "var(--s3)", minBlockSize: "2.9em" }}>
          {score.cappedBy ? `The categories add up to ${score.categories.reduce((n, c) => n + c.score, 0)}, but one ${score.cappedBy}-severity finding limits the total to ${score.total}.` : `Total: ${score.total}, grade ${score.grade}.`}
        </p>
      </div>
    </div>
  );
}
