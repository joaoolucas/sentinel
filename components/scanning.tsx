"use client";

import { useEffect, useState } from "react";
import { serverIrisPaths } from "@/lib/iris";
import { scoreFindings } from "@/lib/scanner/score";

const PATHS = serverIrisPaths(scoreFindings([]));

/** The scan sends no progress events, so this shows real elapsed time and no invented percentage. */
export function ScanningIris() {
  return (
    <div className="iris" data-scanning aria-hidden="true">
      <Elapsed />
      <svg viewBox="-100 -100 200 200">
        <circle r="100" className="iris-disc" />
        <g className="iris-ticks">{PATHS.map((c) => <path key={c.category} d={c.kept} className="tick-kept" />)}</g>
        <g className="iris-sweep">{PATHS.map((c) => <path key={c.category} d={c.kept} />)}</g>
      </svg>
    </div>
  );
}

function Elapsed() {
  const [seconds, setSeconds] = useState(0);
  useEffect(() => {
    const began = Date.now();
    const timer = setInterval(() => setSeconds(Math.floor((Date.now() - began) / 1000)), 250);
    return () => clearInterval(timer);
  }, []);
  return <p className="iris-pupil"><span className="iris-score">{seconds}<small>s</small></span></p>;
}
