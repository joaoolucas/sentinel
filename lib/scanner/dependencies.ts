import { parse as parseYaml } from "yaml";
import { isShipped } from "./source";
import type { DependencyReport, Finding, Severity, SourceFile, VulnerablePackage } from "./types";

type Ecosystem = "npm" | "PyPI" | "Go" | "crates.io";
export interface Dependency {
  ecosystem: Ecosystem;
  name: string;
  /** Exact version, or null when only a range is known. */
  version: string | null;
}

const EXACT = /^=?v?(\d+\.\d+(?:\.\d+)?(?:[-+.][\w.+-]+)?)$/;
const dirOf = (path: string) => path.slice(0, path.lastIndexOf("/") + 1);
const pyName = (name: string) => name.toLowerCase().replace(/[-_.]+/g, "-");

/** Direct runtime dependencies, with exact versions taken from lockfiles where possible. */
export function collectDependencies(files: SourceFile[]): Dependency[] {
  const byPath = new Map(files.map((f) => [f.path, f.text]));
  const out = new Map<string, Dependency>();
  const add = (ecosystem: Ecosystem, name: string, version: string | null) => {
    const key = `${ecosystem}:${name}`;
    const existing = out.get(`${key}@${version}`) ?? (version === null ? [...out.values()].find((d) => `${d.ecosystem}:${d.name}` === key) : undefined);
    if (!existing) out.set(`${key}@${version}`, { ecosystem, name, version });
  };

  /** Nearest lockfile in this folder or a parent, for workspaces. */
  const nearest = (dir: string, name: string): string | undefined => {
    for (let d = dir; ; d = dirOf(d.slice(0, -1))) {
      const text = byPath.get(d + name);
      if (text !== undefined) return text;
      if (!d) return undefined;
    }
  };

  for (const { path, text } of files) {
    if (!isShipped(path)) continue;
    const base = path.split("/").pop();
    const dir = dirOf(path);
    try {
      if (base === "package.json") {
        const deps = JSON.parse(text).dependencies ?? {};
        const resolve = npmResolver(dir, nearest);
        for (const [name, range] of Object.entries(deps)) {
          if (typeof range !== "string" || /^(?:workspace|file|link|git|https?|catalog):/.test(range)) continue;
          add("npm", name, resolve(name, range) ?? EXACT.exec(range)?.[1] ?? null);
        }
      } else if (base === "pyproject.toml") {
        const lock = nearest(dir, "uv.lock") ?? nearest(dir, "poetry.lock");
        const versions = lock ? tomlPackages(lock) : undefined;
        for (const { name, pinned } of pyprojectDependencies(text)) add("PyPI", name, versions?.get(name) ?? pinned);
      } else if (base === "requirements.txt") {
        for (const line of text.split(/\r?\n/)) {
          const req = requirement(line);
          if (req) add("PyPI", req.name, req.pinned);
        }
      } else if (base === "go.mod") {
        for (const m of text.matchAll(/^\s*(?:require\s+)?([\w.-]+\.[\w.-]+\/\S+)\s+v(\S+)(?!.*\/\/ indirect).*$/gm)) add("Go", m[1], m[2]);
      } else if (base === "Cargo.toml") {
        const lock = nearest(dir, "Cargo.lock");
        const versions = lock ? tomlPackages(lock) : undefined;
        const section = /^\[dependencies\]\s*$([\s\S]*?)(?=^\[|(?![\s\S]))/m.exec(text)?.[1] ?? "";
        for (const m of section.matchAll(/^([\w-]+)\s*[=.]/gm)) add("crates.io", m[1], versions?.get(m[1]) ?? null);
      }
    } catch {
      // A malformed manifest should not stop the scan.
    }
  }
  return [...out.values()];
}

function npmResolver(dir: string, nearest: (dir: string, name: string) => string | undefined) {
  const npm = nearest(dir, "package-lock.json");
  if (npm) {
    const packages = JSON.parse(npm).packages ?? {};
    return (name: string): string | undefined =>
      packages[`${dir}node_modules/${name}`]?.version ?? packages[`node_modules/${name}`]?.version;
  }
  const pnpm = nearest(dir, "pnpm-lock.yaml");
  if (pnpm) {
    const lock = parseYaml(pnpm, { maxAliasCount: 0 });
    const importers = Object.values(lock.importers ?? { ".": lock }) as { dependencies?: Record<string, { version?: string } | string> }[];
    return (name: string): string | undefined => {
      for (const importer of importers) {
        const entry = importer.dependencies?.[name];
        const version = (typeof entry === "string" ? entry : entry?.version)?.split("(")[0];
        if (version && EXACT.test(version)) return version;
      }
    };
  }
  const yarn = nearest(dir, "yarn.lock");
  if (yarn) {
    const versions = new Map<string, string>();
    for (const m of yarn.matchAll(/^"?([^\n]+?)"?:\n\s+version:? "?([^"\n]+)"?/gm)) {
      for (const spec of m[1].split(/",?\s*"?|,\s*/)) versions.set(spec.replace("@npm:", "@").replace(/"/g, ""), m[2]);
    }
    return (name: string, range: string) => versions.get(`${name}@${range}`);
  }
  const bun = nearest(dir, "bun.lock");
  if (bun) {
    const packages = new Map<string, string>();
    for (const m of bun.matchAll(/^\s+"([^"]+)": \["(@?[^"@]+)@(\d[^"]*)"/gm)) packages.set(m[1], m[3]);
    return (name: string) => packages.get(name);
  }
  return () => undefined;
}

function tomlPackages(lock: string): Map<string, string> {
  const map = new Map<string, string>();
  for (const m of lock.matchAll(/\[\[package\]\]\s+name = "([^"]+)"\s+version = "([^"]+)"/g)) {
    map.set(m[1], m[2]);
    map.set(pyName(m[1]), m[2]);
  }
  return map;
}

function requirement(spec: string): { name: string; pinned: string | null } | null {
  const m = /^\s*([A-Za-z0-9][\w.-]*)\s*(?:\[[^\]]*\])?\s*(.*)$/.exec(spec);
  if (!m || /^\s*(?:#|-|https?:|git\+)/.test(spec)) return null;
  return { name: pyName(m[1]), pinned: /^===?\s*([\w.+-]+)/.exec(m[2])?.[1] ?? null };
}

function pyprojectDependencies(text: string) {
  const deps: { name: string; pinned: string | null }[] = [];
  // Quoted items are matched whole, so extras such as "mcp[cli]" do not end the list early.
  const list = /^dependencies\s*=\s*\[((?:[\s,]|#[^\n]*|"[^"]*"|'[^']*')*)\]/m.exec(text)?.[1];
  for (const m of list?.replace(/^\s*#.*$/gm, "").matchAll(/"([^"]+)"|'([^']+)'/g) ?? []) {
    const req = requirement(m[1] ?? m[2]);
    if (req) deps.push(req);
  }
  const poetry = /^\[tool\.poetry\.dependencies\]\s*$([\s\S]*?)(?=^\[|(?![\s\S]))/m.exec(text)?.[1];
  for (const m of poetry?.matchAll(/^([\w.-]+)\s*=/gm) ?? []) {
    if (m[1] !== "python") deps.push({ name: pyName(m[1]), pinned: null });
  }
  return deps;
}

interface OsvVuln {
  id: string;
  summary?: string;
  details?: string;
  withdrawn?: string;
  database_specific?: { severity?: string };
  affected?: { package?: { name?: string }; ranges?: { events?: { fixed?: string }[] }[] }[];
}

const vulnCache = new Map<string, Promise<OsvVuln | null>>();
const OSV = "https://api.osv.dev/v1";

function getVuln(id: string): Promise<OsvVuln | null> {
  let entry = vulnCache.get(id);
  if (!entry) {
    if (vulnCache.size > 5000) vulnCache.clear();
    entry = fetch(`${OSV}/vulns/${encodeURIComponent(id)}`, { signal: AbortSignal.timeout(15_000) })
      .then((r) => (r.ok ? (r.json() as Promise<OsvVuln>) : null))
      .catch(() => null)
      .then((v) => {
        if (!v) vulnCache.delete(id);
        return v;
      });
    vulnCache.set(id, entry);
  }
  return entry;
}

const OSV_SEVERITY: Record<string, Severity> = { CRITICAL: "critical", HIGH: "high", MODERATE: "medium", LOW: "low" };
const RANK: Severity[] = ["critical", "high", "medium", "low"];

export async function checkDependencies(deps: Dependency[]): Promise<DependencyReport> {
  const pinned = deps.filter((d): d is Dependency & { version: string } => d.version !== null).slice(0, 1000);
  const report: DependencyReport = { direct: deps.length, checked: pinned.length, available: true, vulnerable: [] };
  if (pinned.length === 0) return report;

  let results: { vulns?: { id: string }[] }[];
  try {
    const res = await fetch(`${OSV}/querybatch`, {
      method: "POST",
      signal: AbortSignal.timeout(20_000),
      headers: { "content-type": "application/json" },
      body: JSON.stringify({
        queries: pinned.map((d) => ({ package: { name: d.name, ecosystem: d.ecosystem }, version: d.version })),
      }),
    });
    if (!res.ok) throw new Error(`OSV ${res.status}`);
    results = (await res.json()).results;
  } catch {
    return { ...report, checked: 0, available: false };
  }

  const packages = await Promise.all(
    pinned.map(async (dep, i): Promise<VulnerablePackage | null> => {
      const ids = (results[i]?.vulns ?? []).map((v) => v.id);
      // PyPI and Go advisories are mirrored under several ids. GHSA entries carry the severity.
      const preferred = ids.some((id) => id.startsWith("GHSA-")) ? ids.filter((id) => id.startsWith("GHSA-")) : ids;
      const vulns = (await Promise.all(preferred.slice(0, 40).map(getVuln))).filter((v): v is OsvVuln => !!v && !v.withdrawn);
      if (vulns.length === 0) return null;
      const severity = vulns
        .map((v) => OSV_SEVERITY[v.database_specific?.severity ?? ""] ?? "medium")
        .sort((a, b) => RANK.indexOf(a) - RANK.indexOf(b))[0];
      return {
        ecosystem: dep.ecosystem,
        name: dep.name,
        versions: [dep.version],
        severity,
        advisories: vulns.map((v) => ({
          id: v.id,
          summary: v.summary ?? v.details?.slice(0, 120) ?? "No summary",
          fixed: v.affected
            ?.filter((a) => a.package?.name === dep.name)
            .flatMap((a) => a.ranges ?? [])
            .flatMap((r) => r.events ?? [])
            .findLast((e) => e.fixed)?.fixed,
        })),
      };
    }),
  );
  const merged = new Map<string, VulnerablePackage>();
  for (const p of packages) {
    if (!p) continue;
    const key = `${p.ecosystem}:${p.name}`;
    const seen = merged.get(key);
    if (!seen) {
      merged.set(key, p);
      continue;
    }
    seen.versions.push(...p.versions);
    seen.advisories.push(...p.advisories.filter((a) => !seen.advisories.some((b) => b.id === a.id)));
    if (RANK.indexOf(p.severity) < RANK.indexOf(seen.severity)) seen.severity = p.severity;
  }
  report.vulnerable = [...merged.values()].sort((a, b) => RANK.indexOf(a.severity) - RANK.indexOf(b.severity));
  return report;
}

/**
 * An advisory in a dependency does not prove that the server is exploitable,
 * so each one counts one level lower than its published severity.
 */
const DOWNGRADE: Record<Severity, Severity> = { critical: "high", high: "medium", medium: "low", low: "low" };

export function dependencyFindings(report: DependencyReport): Finding[] {
  return report.vulnerable.map((p) => {
    const fixes = [...new Set(p.advisories.map((a) => a.fixed).filter(Boolean))];
    return {
      rule: `vulnerable-${p.ecosystem}-${p.name}`,
      category: "dependencies",
      severity: DOWNGRADE[p.severity],
      title: `${p.name} ${p.versions.length > 2 ? `(${p.versions.length} versions)` : p.versions.join(" and ")} has ${p.advisories.length === 1 ? "a known vulnerability" : `${p.advisories.length} known vulnerabilities`}`,
      detail: `${p.advisories[0].summary}. Published severity: ${p.severity === "medium" ? "moderate" : p.severity}.`.replace("..", "."),
      fix: fixes.length ? `Update ${p.name}. Fixes were released in ${fixes.join(", ")}.` : `No fixed version is listed. Check the advisory for ${p.name}.`,
      sites: [],
      count: p.advisories.length,
    };
  });
}
