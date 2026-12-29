import { parseRepo } from "../lib/scanner/repo";
import { scanRepo } from "../lib/scanner/index";

const args = process.argv.slice(2);
const json = args.includes("--json");
const repo = parseRepo(args.find((a) => !a.startsWith("--")) ?? "");
if (!repo) {
  console.error("Usage: pnpm scan owner/repo [--json]");
  process.exit(2);
}

const r = await scanRepo(repo.owner, repo.name);
if (json) {
  console.log(JSON.stringify(r, null, 2));
} else {
  console.log(`${r.repo}  ${r.score.total}/100 (${r.score.grade})${r.isMcpServer ? "" : "  [no MCP server found]"}`);
  console.log(r.score.categories.map((c) => `${c.label} ${c.score}/${c.max}`).join("  "));
  console.log(`Can: ${r.capabilities.map((c) => `${c.label} (${c.count})`).join(", ") || "none found"}`);
  console.log(`Dependencies: ${r.dependencies.checked} of ${r.dependencies.direct} checked\n`);
  for (const f of r.findings) {
    console.log(`[${f.severity}] ${f.title} (${f.count})`);
    for (const s of f.sites) console.log(`    ${s.file}${s.line ? `:${s.line}` : ""}  ${s.evidence ?? ""}`);
  }
}
