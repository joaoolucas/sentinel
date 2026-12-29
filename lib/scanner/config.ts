import { scoreFindings, sortFindings } from "./score";
import { findSecrets, isPlaceholder, isSecretName, isWalletSecretName, mask } from "./secrets";
import type { Category, Finding, Score, Severity } from "./types";

// This module runs in the browser. Keep it free of Node and network code:
// pasted configs often contain live credentials and must not leave the page.

export interface ConfigReport {
  servers: { name: string; runs: string }[];
  findings: Finding[];
  score: Score;
}

interface ServerEntry {
  command?: unknown;
  args?: unknown;
  env?: unknown;
  url?: unknown;
  serverUrl?: unknown;
  httpUrl?: unknown;
  headers?: unknown;
  autoApprove?: unknown;
  alwaysAllow?: unknown;
  trust?: unknown;
}

const RISKY_TOOL = /(?:^|[_-])(?:send|transfer|pay|sign|approve|swap|buy|sell|withdraw|exec|execute|run|shell|command|write|edit|delete|remove|move|push|deploy)(?:$|[_-])/i;

const isObject = (v: unknown): v is Record<string, unknown> => typeof v === "object" && v !== null && !Array.isArray(v);

/** Removes comments and trailing commas, which VS Code allows. Leaves strings alone. */
export function parseJsonc(text: string): unknown {
  const noComments = text.replace(/("(?:\\.|[^"\\])*")|\/\/[^\n]*|\/\*[\s\S]*?\*\//g, (_, str) => str ?? "");
  return JSON.parse(noComments.replace(/("(?:\\.|[^"\\])*")|,(?=\s*[}\]])/g, (_, str) => str ?? ""));
}

function findServers(root: unknown): Record<string, unknown> | null {
  if (!isObject(root)) return null;
  for (const candidate of [root.mcpServers, root.servers, isObject(root.mcp) ? (root.mcp.servers ?? root.mcp) : null, root.context_servers]) {
    if (isObject(candidate)) return candidate;
  }
  const values = Object.values(root);
  const looksLikeMap = values.length > 0 && values.every((v) => isObject(v) && ("command" in v || "url" in v));
  if (looksLikeMap) return root;
  return "command" in root || "url" in root ? { server: root } : null;
}

export function analyzeConfig(text: string): ConfigReport {
  let root: unknown;
  try {
    root = parseJsonc(text);
  } catch {
    throw new Error("This is not valid JSON. Check for a missing bracket, quote or comma.");
  }
  const servers = findServers(root);
  if (!servers || Object.keys(servers).length === 0) {
    throw new Error('No MCP servers found. Paste the whole file, including the "mcpServers" or "servers" key.');
  }

  const hits = new Map<string, Finding>();
  const hit = (rule: string, server: string, evidence: string, category: Category, severity: Severity, title: string, detail: string, fix: string) => {
    const f = hits.get(rule) ?? { rule, category, severity, title, detail, fix, sites: [], count: 0 };
    f.count++;
    f.sites.push({ file: server, evidence });
    hits.set(rule, f);
  };

  const summary: ConfigReport["servers"] = [];
  for (const [name, raw] of Object.entries(servers)) {
    if (!isObject(raw)) continue;
    const s = raw as ServerEntry;
    const list = Array.isArray(s.command) ? s.command.map(String) : typeof s.command === "string" ? [s.command] : [];
    const command = list[0] ?? "";
    const args = [...list.slice(1), ...(Array.isArray(s.args) ? s.args.map(String) : [])];
    const url = [s.url, s.serverUrl, s.httpUrl].find((u): u is string => typeof u === "string");
    const line = [command, ...args].join(" ");
    const bin = command.split(/[\\/]/).pop()?.replace(/\.(?:exe|cmd)$/i, "") ?? "";

    checkCredentials(name, s, args, url, hit);
    checkLauncher(name, bin, args, line, hit);
    checkReach(name, bin, args, line, url, hit);

    const approved = [s.autoApprove, s.alwaysAllow].flatMap((v) => (Array.isArray(v) ? v.map(String) : v === true ? ["*"] : []));
    if (s.trust === true) approved.push("*");
    const risky = approved.filter((t) => RISKY_TOOL.test(t));
    if (approved.includes("*")) {
      hit("auto-approve-all", name, "all tools", "permissions", "high", "Every tool runs without asking",
        "A prompt hidden in a web page or file can trigger these tools without your approval.",
        "Auto-approve only tools that read data. Keep confirmation on for anything that writes, runs or pays.");
    } else if (risky.length) {
      hit("auto-approve-risky", name, risky.slice(0, 6).join(", "), "permissions", "high", "A tool that acts runs without asking",
        "Going by its name, this tool can pay, write or run something. A hidden prompt can trigger it without your approval.",
        "Remove it from the auto-approve list, so the agent has to ask each time.");
    } else if (approved.length) {
      hit("auto-approve", name, approved.slice(0, 6).join(", "), "permissions", "low", "Some tools run without asking",
        "A prompt hidden in a web page or file can trigger these tools without your approval.",
        "Check that each tool on the auto-approve list only reads data.");
    }
    summary.push({ name, runs: describe(bin, args, url) });
  }

  const findings = sortFindings([...hits.values()]);
  return { servers: summary, findings, score: scoreFindings(findings) };
}

type Hit = (rule: string, server: string, evidence: string, category: Category, severity: Severity, title: string, detail: string, fix: string) => void;

function checkCredentials(name: string, s: ServerEntry, args: string[], url: string | undefined, hit: Hit) {
  const pairs: [string, string][] = [];
  for (const group of [s.env, s.headers]) {
    if (isObject(group)) for (const [k, v] of Object.entries(group)) if (typeof v === "string") pairs.push([k, v]);
  }
  args.forEach((arg, i) => {
    const flag = /^--?([\w-]+)=(.+)$/.exec(arg);
    if (flag) pairs.push([flag[1], flag[2]]);
    else if (/^--?[\w-]+$/.test(args[i - 1] ?? "") && !arg.startsWith("-")) pairs.push([args[i - 1].replace(/^-+/, ""), arg]);
    else pairs.push(["", arg]);
  });
  if (url) {
    try {
      const u = new URL(url);
      u.searchParams.forEach((v, k) => pairs.push([k, v]));
      if (u.password) pairs.push(["password", u.password]);
    } catch {
      // Not a full URL, for example a ${VAR}.
    }
  }

  for (const [key, value] of pairs) {
    const label = key || "argument";
    if (isWalletSecretName(key) || findSecrets(`private_key=${value}`).some((m) => m.kind === "wallet-key") || findSecrets(`mnemonic=${value}`).some((m) => m.kind === "seed-phrase")) {
      const looksWallet = /^(?:0x)?[0-9a-f]{64}$/i.test(value) || value.split(" ").length >= 12 || /^[1-9A-HJ-NP-Za-km-z]{80,90}$/.test(value);
      if (looksWallet) {
        hit("config-wallet-key", name, `${label}: ${mask(value)}`, "wallet", "critical", "Wallet key stored in plain text",
          "Every program that can read this file can empty the wallet.",
          "Move the funds to a new wallet. Give the agent a session key or smart account with a spending limit.");
        continue;
      }
      if (isWalletSecretName(key)) {
        hit("config-wallet-access", name, label, "wallet", "medium", "Server receives a wallet or private key",
          "The server gets full signing rights, not a limited permission.",
          "Use a separate wallet with a small balance, or a signer that enforces limits.");
      }
    }
    const known = findSecrets(value)[0];
    const bearer = /^(?:Bearer|Basic|token)\s+(.+)$/i.exec(value)?.[1];
    const bare = bearer ?? value;
    if (known || (isSecretName(key) && bare.length >= 8 && !isPlaceholder(bare) && !/\$\{|^(?:true|false|https?:.*)$/.test(bare))) {
      hit("config-secret", name, `${label}: ${mask(bare)}`, "secrets", "high", "Credential stored in plain text",
        "Config files get synced, backed up and committed by accident, and other programs can read them.",
        "Reference an environment variable or an input prompt instead. Rotate the credential if this file was ever shared.");
    }
  }
}

function checkLauncher(name: string, bin: string, args: string[], line: string, hit: Hit) {
  if (/^(?:npx|bunx|pnpx|pnpm|yarn|npm)$/.test(bin)) {
    const pkg = packageArg(args);
    if (pkg && !/^[./~]|^[A-Za-z]:/.test(pkg) && !/.@\d+\.\d+/.test(pkg)) unpinned(pkg, `${pkg.replace(/(.)@[^/]*$/, "$1")}@1.2.3`);
  } else if (/^(?:uvx|pipx)$/.test(bin) || (bin === "uv" && args.includes("tool"))) {
    const from = args.indexOf("--from");
    const pkg = from >= 0 ? args[from + 1] : packageArg(args);
    if (pkg && !/==|@\d/.test(pkg) && !/^[./~]/.test(pkg)) unpinned(pkg, `${pkg.replace(/@latest$/, "")}==1.2.3`);
  } else if (bin === "docker" || bin === "podman") {
    const image = args.slice(1).find((a, i, all) => /^[\w.-]+(?:\/[\w.-]+)+(?::[\w.-]+)?(?:@sha256:\w+)?$/.test(a) && !/^(?:-v|--volume|--mount|-w|-e|--env)$/.test(all[i - 1] ?? ""));
    if (image && (!/:[\w.-]+$|@sha256/.test(image) || image.endsWith(":latest"))) unpinned(image, `${image.replace(/:latest$/, "")}:1.2.3`);
  }
  function unpinned(pkg: string, example: string) {
    hit("config-unpinned", name, pkg, "dependencies", "medium", "Version is not pinned",
      "The newest release runs every time. If the publisher's account is hijacked, you run the attacker's code.",
      `Pin the version you reviewed, for example ${example}.`);
  }
  if (/\b(?:curl|wget|iwr)\b[^|]*\|\s*(?:ba|z)?sh\b/.test(line)) {
    hit("config-pipe-shell", name, "download piped to a shell", "dependencies", "high", "Runs a downloaded script",
      "Whoever controls that address can run any command on your machine.",
      "Install the server once from a package you can review and pin.");
  } else if (/^(?:ba|z)?sh$|^(?:cmd|powershell|pwsh)$/.test(bin) && !/^\/c (?:npx|uvx)\b/i.test(args.join(" "))) {
    hit("config-shell", name, bin, "permissions", "low", "Started through a shell",
      "A shell expands variables and wildcards, which makes the command harder to review.",
      "Call the program directly in \"command\" and list its arguments in \"args\".");
  }
}

function packageArg(args: string[]): string | undefined {
  const skip = new Set(["exec", "dlx", "x", "run", "tool"]);
  const flagged = args.findIndex((a) => a === "-p" || a === "--package");
  if (flagged >= 0) return args[flagged + 1];
  return args.find((a) => !a.startsWith("-") && !skip.has(a));
}

function checkReach(name: string, bin: string, args: string[], line: string, url: string | undefined, hit: Hit) {
  const paths = args.flatMap((a) => (bin === "docker" || bin === "podman" ? (/^(?:type=bind,)?(?:src=|source=)?([^:,]+)[:,]/.exec(a)?.[1] ?? []) : [a.replace(/^--?[\w-]+=/, "")]));
  const broad = paths.find((p) => /^(?:\/|~\/?|\$\{?HOME\}?\/?|[A-Za-z]:[\\/]*|\/(?:Users|home)(?:\/[^/]+)?\/?|[A-Za-z]:[\\/]+Users(?:[\\/]+[^\\/]+)?[\\/]*)$/.test(p));
  if (broad) {
    hit("config-broad-path", name, broad, "permissions", "high", "Access to a whole home folder or disk",
      "That includes SSH keys, browser profiles, wallets and other credentials.",
      "List only the project folders the agent needs.");
  }
  if (/--privileged\b|docker\.sock/.test(line)) {
    hit("config-container-escape", name, /docker\.sock/.test(line) ? "docker.sock" : "--privileged", "permissions", "high", "Container has control of the host",
      "This option removes the isolation that the container is there to provide.",
      "Remove it. Mount single folders and grant single capabilities instead.");
  }
  const flag = /--(?:allow-all|dangerously[\w-]*|yolo|no-sandbox|unrestricted|allow-write(?:-all)?|disable-security)\b/.exec(line)?.[0];
  if (flag) {
    hit("config-unsafe-flag", name, flag, "permissions", "medium", "Safety checks turned off by a flag",
      "The server skips a protection that its authors turned on by default.",
      "Remove the flag, and allow only the single actions you need.");
  }
  if (url && /^http:\/\/(?!localhost|127\.|\[::1\]|0\.0\.0\.0)/i.test(url)) {
    hit("config-http", name, safeHost(url), "permissions", "high", "Remote server without encryption",
      "Anyone on the network can read the traffic, and change the tools your agent sees.",
      "Use the https address.");
  }
}

function safeHost(url: string): string {
  try {
    return new URL(url).host;
  } catch {
    return "remote address";
  }
}

function describe(bin: string, args: string[], url: string | undefined): string {
  if (url) return safeHost(url);
  const pkg = /^(?:npx|bunx|uvx|pipx|pnpm)$/.test(bin) ? packageArg(args) : undefined;
  return pkg ? `${bin} ${pkg}` : bin || "unknown";
}
