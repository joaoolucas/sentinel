import type { Category, Finding, Score, Severity } from "./types";

export const CATEGORY_MAX: Record<Category, number> = {
  secrets: 30,
  permissions: 25,
  wallet: 20,
  dependencies: 25,
};

export const CATEGORY_LABEL: Record<Category, string> = {
  secrets: "Secrets",
  permissions: "Permissions",
  wallet: "Wallet access",
  dependencies: "Dependencies",
};

/** Share of a category's points that one finding removes. */
export const PENALTY: Record<Severity, number> = {
  critical: 1,
  high: 0.6,
  medium: 0.25,
  low: 0.08,
};

/** The worst finding limits the total, so one leaked key cannot hide behind clean categories. */
export const TOTAL_CAP: Partial<Record<Severity, number>> = { critical: 40, high: 75 };

export const SEVERITY_ORDER: Severity[] = ["critical", "high", "medium", "low"];

export function gradeFor(total: number): Score["grade"] {
  if (total >= 90) return "A";
  if (total >= 75) return "B";
  if (total >= 60) return "C";
  if (total >= 40) return "D";
  return "F";
}

export function scoreFindings(findings: Finding[]): Score {
  const categories = (Object.keys(CATEGORY_MAX) as Category[]).map((category) => {
    const max = CATEGORY_MAX[category];
    const lost = findings
      .filter((f) => f.category === category)
      .reduce((sum, f) => sum + PENALTY[f.severity], 0);
    return {
      category,
      label: CATEGORY_LABEL[category],
      max,
      score: Math.round(max * Math.max(0, 1 - lost)),
    };
  });

  const sum = categories.reduce((n, c) => n + c.score, 0);
  const worst = SEVERITY_ORDER.find((s) => findings.some((f) => f.severity === s));
  const cap = worst ? TOTAL_CAP[worst] : undefined;
  const capped = cap !== undefined && sum > cap;
  const total = capped ? cap : sum;

  return { total, grade: gradeFor(total), cappedBy: capped ? worst : undefined, categories };
}

export function sortFindings(findings: Finding[]): Finding[] {
  return [...findings].sort(
    (a, b) => SEVERITY_ORDER.indexOf(a.severity) - SEVERITY_ORDER.indexOf(b.severity),
  );
}
