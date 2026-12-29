export type Severity = "critical" | "high" | "medium" | "low";
export type Category = "secrets" | "permissions" | "wallet" | "dependencies";

export interface Finding {
  rule: string;
  category: Category;
  severity: Severity;
  title: string;
  detail: string;
  fix: string;
  /** Where it was found. Secret values are always masked. */
  sites: Site[];
  /** Total matches, which can be higher than sites.length. */
  count: number;
}

export interface Site {
  file: string;
  line?: number;
  evidence?: string;
}

export interface Capability {
  id: CapabilityId;
  label: string;
  count: number;
  sites: Site[];
}

export type CapabilityId =
  | "shell"
  | "eval"
  | "fs-read"
  | "fs-write"
  | "network"
  | "listen"
  | "wallet-sign"
  | "wallet-key";

export interface VulnerablePackage {
  ecosystem: string;
  name: string;
  /** Every affected version in use. A monorepo can have several. */
  versions: string[];
  severity: Severity;
  advisories: { id: string; summary: string; fixed?: string }[];
}

export interface DependencyReport {
  direct: number;
  checked: number;
  /** False when the advisory database could not be reached. */
  available: boolean;
  vulnerable: VulnerablePackage[];
}

export interface CategoryScore {
  category: Category;
  label: string;
  score: number;
  max: number;
}

export interface Score {
  total: number;
  grade: "A" | "B" | "C" | "D" | "F";
  /** Set when a severe finding limits the total. */
  cappedBy?: Severity;
  categories: CategoryScore[];
}

export interface RepoReport {
  repo: string;
  commit: string | null;
  scannedAt: string;
  isMcpServer: boolean;
  filesScanned: number;
  truncated: boolean;
  score: Score;
  capabilities: Capability[];
  envVars: string[];
  findings: Finding[];
  dependencies: DependencyReport;
}

export interface SourceFile {
  path: string;
  text: string;
}
