import type { Metadata } from "next";
import { ScoreBench } from "@/components/score-bench";
import { CATEGORY_LABEL, CATEGORY_MAX, PENALTY, SEVERITY_ORDER, TOTAL_CAP } from "@/lib/scanner/score";
import type { Category } from "@/lib/scanner/types";

export const metadata: Metadata = { title: "Method", description: "How Sentinel scans a repository and calculates the score." };

const CHECKS: Record<Category, string[]> = {
  secrets: [
    "Tokens and keys in the formats used by AWS, GitHub, OpenAI, Anthropic, Stripe, Slack, npm, Hugging Face, Telegram and Google",
    "Private key files and .env files with real-looking values",
    "Child processes that receive every environment variable",
  ],
  permissions: [
    "Shell commands built from variables, rated higher when the file handles tool calls",
    "Code generated and run at runtime",
    "Servers that listen on every network interface, and TLS checks that can be turned off",
    "Phrases that may steer the model in secret, and invisible characters in the source",
    "Shell, file and network access in the same server",
  ],
  wallet: [
    "Private keys and seed phrases in the code",
    "Code that loads a raw private key",
    "Unlimited token approvals",
    "Signing code with no amount limit or recipient allowlist that we can find by name",
  ],
  dependencies: [
    "Direct runtime dependencies in npm, PyPI, Go and Cargo manifests, checked against the OSV database",
    "Scripts that run when the package is installed",
  ],
};

function Stage({ step, title, id, children }: { step?: number; title: string; id?: string; children: React.ReactNode }) {
  return (
    <section className="stage" id={id}>
      <h2>{step && <span className="step">{step}</span>}<span>{title}</span></h2>
      <div className="stage-body">{children}</div>
    </section>
  );
}

export default function MethodPage() {
  return (
    <div className="page">
      <div className="page-head">
        <h1>How Sentinel scores a server</h1>
        <p className="lead">The same code always gets the same score, unless a new vulnerability is published. No language model is involved in the scan.</p>
      </div>
      <div className="method">
        <Stage step={1} title="Read the source">
          <p>Sentinel downloads the default branch from GitHub and reads it in memory. It never runs the code.</p>
          <p>Tests, docs, examples, scripts, build output and hidden folders are left out, except for the secret check, where they count less.</p>
        </Stage>
        <Stage step={2} title="Run the checks">
          <div className="checks">
            {(Object.keys(CHECKS) as Category[]).map((c) => (
              <div key={c}>
                <h3>{CATEGORY_LABEL[c]} <span className="data soft">{CATEGORY_MAX[c]} points</span></h3>
                <ul>{CHECKS[c].map((t) => <li key={t}>{t}</li>)}</ul>
              </div>
            ))}
          </div>
        </Stage>
        <Stage step={3} title="Take points away">
          <p>Each finding removes a share of the points in its category. A category cannot go below zero. A rule counts once, however many places it matches.</p>
          <div className="scroll">
            <table className="deps">
              <thead><tr><th scope="col">Severity</th><th scope="col">Share of the category lost</th><th scope="col">Highest possible total</th></tr></thead>
              <tbody>
                {SEVERITY_ORDER.map((s) => (
                  <tr key={s}><th scope="row">{s[0].toUpperCase() + s.slice(1)}</th><td className="data">{Math.round(PENALTY[s] * 100)}%</td><td className="data">{TOTAL_CAP[s] ?? 100}</td></tr>
                ))}
              </tbody>
            </table>
          </div>
          <p>A vulnerable dependency counts one level below its published severity, because the server may not use the affected part.</p>
          <p>Grades: A from 90, B from 75, C from 60, D from 40, F below 40. Tick a finding below to see the effect.</p>
          <ScoreBench />
        </Stage>
        <Stage title="What a scan can miss" id="limits">
          <ul className="limits-list">
            <li>Pattern matching cannot follow data through a program. A flagged line may be safe, and a real problem may not match any pattern.</li>
            <li>Dependencies without an exact version in the repository are listed as not checked. Indirect dependencies are not checked.</li>
            <li>Git history is not searched. A secret that was deleted later will not appear.</li>
            <li>Permission checks cover JavaScript, TypeScript and Python best. Go and Rust have fewer rules. Java, Kotlin, C#, Ruby and PHP get little beyond the secret check.</li>
            <li>The published package can differ from the code on GitHub.</li>
          </ul>
        </Stage>
        <Stage title="How the ranking is built">
          <p>Once a day, Sentinel takes the most-starred public repositories with the GitHub topic mcp-server and scans them in order until 1,000 of them contain MCP server code. If a repository cannot be reached, the previous result stays.</p>
        </Stage>
      </div>
    </div>
  );
}
