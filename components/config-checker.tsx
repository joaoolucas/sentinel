"use client";

import { useMemo, useState } from "react";
import { analyzeConfig, type ConfigReport } from "@/lib/scanner/config";
import { SAMPLE_CONFIG } from "@/lib/sample-config";
import { CategoryScores, FindingList } from "./report-parts";
import { ServerIris } from "./server-iris";

export function ConfigChecker() {
  const [text, setText] = useState(SAMPLE_CONFIG);
  const result = useMemo((): { report: ConfigReport } | { error: string } | null => {
    if (!text.trim()) return null;
    try {
      return { report: analyzeConfig(text) };
    } catch (e) {
      return { error: (e as Error).message };
    }
  }, [text]);

  return (
    <div className="checker">
      <div className="editor instrument">
        <div className="editor-head">
          <label htmlFor="config-text">MCP configuration (JSON)</label>
          {text === SAMPLE_CONFIG
            ? <button type="button" className="link-button" onClick={() => setText("")}>Clear the sample</button>
            : <button type="button" className="link-button" onClick={() => setText(SAMPLE_CONFIG)}>Restore the sample</button>}
        </div>
        <textarea id="config-text" value={text} onChange={(e) => setText(e.target.value)} spellCheck={false} autoComplete="off" autoCapitalize="none" placeholder={'{ "mcpServers": { } }'} />
      </div>
      <div className="diagnosis" aria-live="polite">
        {result && "report" in result && <h2 className="visually-hidden">Result</h2>}
        {result === null && <Message title="Nothing to check yet">Paste the file your agent uses, such as claude_desktop_config.json or .cursor/mcp.json.</Message>}
        {result && "error" in result && <Message title="This file cannot be read">{result.error}</Message>}
        {result && "report" in result && (
          <>
            <div className="diagnosis-top">
              <ServerIris score={result.report.score} />
              <CategoryScores score={result.report.score} />
            </div>
            <p className="data soft">{result.report.servers.length === 1 ? "1 server" : `${result.report.servers.length} servers`}: {result.report.servers.map((s) => s.name).join(", ")}</p>
            {result.report.findings.length > 0
              ? <FindingList findings={result.report.findings} />
              : <p>No problems found in this file. Scan each server&apos;s repository to check its code.</p>}
          </>
        )}
      </div>
    </div>
  );
}

function Message({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <div className="empty">
      <h2>{title}</h2>
      <p>{children}</p>
    </div>
  );
}
