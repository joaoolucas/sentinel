"use client";

import { useState } from "react";
import { SEVERITY_ORDER } from "@/lib/scanner/score";
import type { Finding, Severity } from "@/lib/scanner/types";
import { FindingList } from "./report-parts";

const LABEL: Record<Severity, string> = { critical: "Critical", high: "High", medium: "Medium", low: "Low" };

export function FindingsPanel({ findings, blobBase }: { findings: Finding[]; blobBase: string }) {
  const [only, setOnly] = useState<Severity | null>(null);
  const shown = only ? findings.filter((f) => f.severity === only) : findings;
  return (
    <>
      {findings.length > 1 && (
        <div className="chips" role="group" aria-label="Filter findings by severity">
          <button type="button" className="chip" aria-pressed={only === null} onClick={() => setOnly(null)}>All <span className="data">{findings.length}</span></button>
          {SEVERITY_ORDER.map((s) => {
            const count = findings.filter((f) => f.severity === s).length;
            return <button key={s} type="button" className="chip" aria-pressed={only === s} disabled={count === 0} onClick={() => setOnly(only === s ? null : s)}>{LABEL[s]} <span className="data">{count}</span></button>;
          })}
        </div>
      )}
      <FindingList findings={shown} blobBase={blobBase} />
    </>
  );
}
