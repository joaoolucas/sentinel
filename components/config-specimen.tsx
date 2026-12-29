import { analyzeConfig } from "@/lib/scanner/config";
import { SAMPLE_CONFIG } from "@/lib/sample-config";
import { SeverityMark } from "./report-parts";

/** The sample file with the output of the real check, placed next to the line that caused it. */
export function ConfigSpecimen() {
  const lines = SAMPLE_CONFIG.split("\n");
  const { findings } = analyzeConfig(SAMPLE_CONFIG);
  const marks = lines.map((line, i) => {
    // The server name is the nearest key above that opens a block at the same depth.
    const server = lines.slice(0, i + 1).findLast((l) => /^ {4}"/.test(l))?.trim().split('"')[1];
    return findings.filter((f) => f.sites.some((s) => s.file === server && s.evidence && line.includes(s.evidence)));
  });
  return (
    <div className="specimen">
      <ol aria-label="Sample configuration with its findings">
        {lines.map((line, i) => (
          <li key={i} data-severity={marks[i][0]?.severity}>
            <code style={{ paddingInlineStart: `${line.search(/\S/) + 2}ch` }}>{line.trim()}</code>
            {marks[i].length > 0 && <span className="marks">{marks[i].map((f) => <span key={f.rule}><SeverityMark severity={f.severity} />{f.title}</span>)}</span>}
          </li>
        ))}
      </ol>
    </div>
  );
}
