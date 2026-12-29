import { checkDependencies, collectDependencies, dependencyFindings } from "./dependencies";
import { downloadRepo } from "./github";
import { scoreFindings, sortFindings } from "./score";
import { analyzeSource } from "./source";
import type { RepoReport, SourceFile } from "./types";

export async function scanRepo(owner: string, name: string): Promise<RepoReport> {
  const { commit, files, truncated } = await downloadRepo(owner, name);
  return scanFiles(`${owner}/${name}`, files, { commit, truncated });
}

export async function scanFiles(
  repo: string,
  files: SourceFile[],
  meta: { commit: string | null; truncated: boolean },
): Promise<RepoReport> {
  const source = analyzeSource(files);
  const dependencies = await checkDependencies(collectDependencies(files));
  const findings = sortFindings([...source.findings, ...dependencyFindings(dependencies)]);
  return {
    repo,
    ...meta,
    scannedAt: new Date().toISOString(),
    isMcpServer: source.isMcpServer,
    filesScanned: files.length,
    score: scoreFindings(findings),
    capabilities: source.capabilities,
    envVars: source.envVars,
    findings,
    dependencies,
  };
}
