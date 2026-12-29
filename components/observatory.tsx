"use client";

import Link from "next/link";
import { useState, ViewTransition } from "react";
import { capabilityBit, type Fibre } from "@/lib/iris";
import { formatNumber } from "@/lib/site";
import type { CapabilityId } from "@/lib/scanner/types";
import { ScanForm } from "./scan-form";
import { SurveyIris } from "./survey-iris";

export interface ReachRow {
  id: CapabilityId;
  label: string;
  risk: string;
  count: number;
}

/** The survey iris stays in view while the text beside it scrolls and changes what it shows. */
export function Observatory({ fibres, reach, updated }: { fibres: Fibre[]; reach: ReachRow[]; updated: string }) {
  const [scanning, setScanning] = useState(false);
  const [pinned, setPinned] = useState<CapabilityId | null>(null);
  const [hovered, setHovered] = useState<CapabilityId | null>(null);
  const shown = hovered ?? pinned;

  return (
    <section className="observatory">
      <div className="observatory-text">
        <div className="opening">
          <h1>Inspect the server before your agent connects</h1>
          <div className="opening-act">
            <p className="lead">Sentinel reads the source code of an MCP server and scores what it can access, leak or spend.</p>
            <ScanForm examples={["github/github-mcp-server", "upstash/context7"]} onPending={setScanning} />
          </div>
          <p className="how-to-read">Each line is one of {formatNumber(fibres.length)} popular servers, scored on {updated}. The further it reaches in, the more points it lost. The dot at its tip grows with GitHub stars.</p>
        </div>

        <div className="reach">
          <h2>What an agent inherits</h2>
          <p className="lead">A hidden prompt in a web page can take over an agent. It then holds every permission of every connected server.</p>
          <ul className="reach-list" onPointerLeave={() => setHovered(null)}>
            {reach.map((r) => {
              const share = (r.count / fibres.length) * 100;
              return (
                <li key={r.id}>
                  <button type="button" aria-pressed={shown === r.id} onPointerEnter={(e) => e.pointerType === "mouse" && setHovered(r.id)}
                    onClick={() => {
                      setHovered(null);
                      setPinned(pinned === r.id ? null : r.id);
                    }}>
                    <strong>{r.label}</strong>
                    <span className="share">{share > 0 && share < 1 ? "<1" : Math.round(share)}%</span>
                    <span>{r.risk}</span>
                  </button>
                </li>
              );
            })}
          </ul>
          <p className="small soft">Share of surveyed servers whose code can do this. Select one to find those servers in the iris, or <Link href={shown ? `/ranking?can=${shown}` : "/ranking"}>list them in the ranking</Link>.</p>
        </div>
      </div>
      <div className="observatory-disc">
        <ViewTransition name="iris" share="iris-share" default="none">
          <SurveyIris fibres={fibres} highlight={shown ? capabilityBit(shown) : 0} scanning={scanning} />
        </ViewTransition>
      </div>
    </section>
  );
}
