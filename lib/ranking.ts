import type { CapabilityId, Category, Severity } from "./scanner/types";

export interface RankingEntry {
  repo: string;
  stars: number;
  description: string;
  language: string | null;
  commit: string | null;
  score: number;
  /** Change since the previous run, when the server was already listed. */
  change: number | null;
  categories: Record<Category, number>;
  capabilities: CapabilityId[];
  /**
   * Counts only. The public list never says where a secret is,
   * so it cannot be used as a map to live credentials.
   */
  findings: Record<Severity, number>;
}

export interface Ranking {
  generatedAt: string;
  candidates: number;
  skipped: { noServer: number; tooLarge: number; unavailable: number };
  /** Ordered by GitHub stars. */
  servers: RankingEntry[];
}
