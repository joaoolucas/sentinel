import { findSecrets, isPlaceholder, isSecretName, isWalletSecretName, mask } from "./secrets";
import type { Capability, CapabilityId, Category, Finding, Severity, Site, SourceFile } from "./types";

const MAX_SITES = 5;
const CODE = /\.(?:[cm]?[jt]sx?|py|go|rs|java|kt|cs|rb|php)$/i;
const JS = /\.[cm]?[jt]sx?$/i;
const PY = /\.py$/i;

/** Tests, docs, samples and generated output do not run in the server. */
const NOT_SHIPPED =
  /(?:^|\/)(?:\.[^/]+|[^/]+[-_]tests?|tests?|__tests__|__mocks__|specs?|[^/]*e2e[^/]*|examples?|samples?|demos?|docs?|fixtures?|testdata|mocks?|benchmarks?|evals?|node_modules|vendor|third_party|dist|build|out|scripts|website|legacy|dev)\/|[._-](?:test|spec|mock|stories)\.[^/]+$|(?:^|\/)(?:test_[^/]+|conftest)\.py$|_test\.(?:go|py)$|\.(?:mdx?|rst)$|\.min\.js$|\.d\.ts$/i;
export const isShipped = (path: string) => !NOT_SHIPPED.test(path);

const COMMENT = /^\s*(?:\/\/|\/?\*|#(?!\[)|<!--)/;

const CAPABILITY_LABEL: Record<CapabilityId, string> = {
  shell: "Run shell commands",
  eval: "Run generated code",
  "fs-read": "Read files",
  "fs-write": "Write or delete files",
  network: "Make network requests",
  listen: "Accept network connections",
  "wallet-sign": "Sign blockchain transactions",
  "wallet-key": "Read a wallet private key",
};

const MCP_SERVER =
  /new McpServer\(|\bFastMCP\(|NewMCPServer\(|mcp\.NewServer\(|\bMcpServer\.(?:sync|async)\(|\[McpServerTool|@McpTool\b|#\[tool(?:_router|_handler|\()|ListToolsRequestSchema|@(?:mcp|server|app)\.(?:tool|list_tools)\(|mcp\.server(?:\.lowlevel)? import/;
const TOOL_HANDLER =
  /registerTool\(|\.tool\(|setRequestHandler\(|CallToolRequest|@(?:mcp|server|app)\.(?:tool|call_tool)|AddTool\(|#\[tool/;
const WALLET_LIB =
  /["'](?:ethers|viem(?:\/[\w-]+)?|web3|@solana\/(?:web3\.js|kit)|@mysten\/sui[^"']*|near-api-js|bitcoinjs-lib|@coral-xyz\/anchor|tronweb)["']|\b(?:from|import)\s+(?:web3|eth_account|solders|solana)\b|go-ethereum/;

interface Hit {
  category: Category;
  severity: Severity;
  title: string;
  detail: string;
  fix: string;
  sites: Site[];
  count: number;
}

export interface SourceAnalysis {
  isMcpServer: boolean;
  capabilities: Capability[];
  envVars: string[];
  findings: Finding[];
}

export function analyzeSource(files: SourceFile[]): SourceAnalysis {
  const hits = new Map<string, Hit>();
  const caps = new Map<CapabilityId, { count: number; sites: Site[] }>();
  const envVars = new Set<string>();
  let isMcpServer = false;
  let hasSpendLimit = false;

  const walletRepo = files.some((f) => isShipped(f.path) && CODE.test(f.path) && WALLET_LIB.test(f.text));

  const hit = (rule: string, site: Site, meta: Omit<Hit, "sites" | "count">) => {
    const entry = hits.get(rule) ?? { ...meta, sites: [], count: 0 };
    entry.count++;
    if (entry.sites.length < MAX_SITES) entry.sites.push(site);
    hits.set(rule, entry);
  };
  const cap = (id: CapabilityId, site: Site) => {
    const entry = caps.get(id) ?? { count: 0, sites: [] };
    entry.count++;
    if (entry.sites.length < MAX_SITES) entry.sites.push(site);
    caps.set(id, entry);
  };

  for (const { path, text } of files) {
    const shipped = isShipped(path);
    const base = path.split("/").pop() ?? path;
    const lines = text.split(/\r?\n/);

    scanSecrets(path, base, text, lines, shipped, hit);
    if (!shipped) continue;

    if (base === "package.json") scanInstallScripts(path, text, hit);
    if (!CODE.test(path)) continue;

    if (MCP_SERVER.test(text)) isMcpServer = true;
    const js = JS.test(path);
    const py = PY.test(path);
    const hasChildProcess = js && /child_process|["'](?:execa|zx|node-pty|shelljs)["']/.test(text);
    const handlesTools = TOOL_HANDLER.test(text);

    lines.forEach((line, i) => {
      if (line.length > 2000 || COMMENT.test(line)) return;
      const site: Site = { file: path, line: i + 1, evidence: snippet(line) };

      for (const m of line.matchAll(/process\.env\.([A-Z][A-Z0-9_]+)|process\.env\[["']([A-Z][A-Z0-9_]+)|os\.(?:getenv|Getenv)\(["']([A-Z][A-Z0-9_]+)|os\.environ(?:\.get\(|\[)["']([A-Z][A-Z0-9_]+)|env::var\("([A-Z][A-Z0-9_]+)/g)) {
        const name = m[1] ?? m[2] ?? m[3] ?? m[4] ?? m[5];
        if (isSecretName(name)) envVars.add(name);
        if (walletRepo && isWalletSecretName(name)) cap("wallet-key", site);
      }

      // Shell
      const jsShell = hasChildProcess && /(?:^|[^.\w])(?:exec|execSync|spawn|spawnSync|execFile|execFileSync|execa|execaCommand)\s*\(|(?:child_process|\bcp)\.(?:exec|spawn)/.test(line) && !/\bfunction\b|\bimport\b/.test(line);
      const pyShell = py && /\bsubprocess\.(?:run|Popen|call|check_output|check_call)\(|\bos\.(?:system|popen)\(|create_subprocess_(?:exec|shell)\(/.test(line);
      if (jsShell || pyShell || /\bexec\.Command(?:Context)?\(|\bCommand::new\(|Runtime\.getRuntime\(\)\.exec|Process\.Start\(/.test(line)) {
        cap("shell", site);
        if ((jsShell && /\bexec(?:Sync)?\s*\(\s*`[^`]*\$\{/.test(line)) || (pyShell && /os\.(?:system|popen)\(\s*f["']|\(\s*f["'].*shell\s*=\s*True/.test(line))) {
          hit(handlesTools ? "shell-injection-tool" : "shell-injection", site, {
            category: "permissions",
            severity: handlesTools ? "high" : "medium",
            title: "Shell command built from variables",
            detail: handlesTools
              ? "The same file handles tool calls. If tool input reaches this string, a prompt can run any command on the host."
              : "If untrusted input reaches this string, it can run any command on the host.",
            fix: "Pass arguments as an array with execFile, spawn or subprocess.run([...]) and leave the shell off.",
          });
        }
      }

      // Generated code
      const bare = withoutText(line);
      if ((js && /(?:^|[^.\w$-])eval\((?!\s*(?:\)|""\s*\)|\w+\??\s*:))|new Function\s*\((?!\s*(?:""\s*)?\))|\bvm\.runIn/.test(bare) && !/return import\(|function eval/.test(line)) || (py && /(?:^|[^.\w-])(?:eval|exec)\((?!\s*(?:""\s*)?\))/.test(bare) && !/\bdef (?:eval|exec)\b/.test(line))) {
        cap("eval", site);
        hit("dynamic-code", site, {
          category: "permissions",
          severity: "medium",
          title: "Runs code generated at runtime",
          detail: "Code created from strings runs with every permission the server has.",
          fix: "Replace it with a parser or a fixed list of operations. If it is the product's purpose, run it in a sandbox.",
        });
      }

      // Files
      if (/\b(?:writeFile|writeFileSync|appendFile|appendFileSync|unlink|unlinkSync|rmSync|rmdir|createWriteStream)\s*\(|\bfs\.rm\(|\bopen\([^)]*,\s*["'][wax]b?\+?["']|\.write_(?:text|bytes)\(|shutil\.(?:rmtree|move|copy)|os\.(?:remove|unlink|WriteFile|RemoveAll|Remove)\(|fs::(?:write|remove_)/.test(line)) cap("fs-write", site);
      if (/\b(?:readFile|readFileSync|readdir|readdirSync|createReadStream)\s*\(|\.read_(?:text|bytes)\(|os\.(?:ReadFile|listdir|walk)\(|fs::read/.test(line)) cap("fs-read", site);

      // Network
      if ((js && /(?:^|[^.\w])fetch\s*\(|\baxios[.(]|\bgot[.(]|\bundici\b/.test(line)) || (py && /\b(?:requests|httpx)\.(?:get|post|put|delete|patch|request|Client|AsyncClient|Session)\(|\baiohttp\.ClientSession/.test(line)) || /\bhttp\.(?:Get|Post|NewRequest(?:WithContext)?)\(|reqwest::/.test(line)) cap("network", site);
      if (/\.listen\s*\(|uvicorn\.run\(|ListenAndServe\(|TcpListener::bind/.test(line)) cap("listen", site);
      if (/(?:\bhost(?:name)?|\bbind\w*|\baddr(?:ess)?)\b[^\[]*["'`]0\.0\.0\.0["'`:]|(?:listen|ListenAndServe)\([^\[]*["'`]0\.0\.0\.0/i.test(line) && !/!==?|===?|includes|\bin\s*[([{]|^\s*["'`-]/.test(line)) {
        hit("bind-all", site, {
          category: "permissions",
          severity: "medium",
          title: "Listens on every network interface",
          detail: "Other machines on the network can reach the server, not only the local agent.",
          fix: "Bind to 127.0.0.1 by default and require authentication before exposing it.",
        });
      }
      if (/rejectUnauthorized\s*:\s*false|NODE_TLS_REJECT_UNAUTHORIZED["']?\]?\s*=\s*["']?0|\bverify\s*=\s*False|InsecureSkipVerify:\s*true|danger_accept_invalid_certs\(true/.test(line)) {
        hit("tls-off", site, {
          category: "permissions",
          severity: "medium",
          title: "TLS certificate checks can be turned off",
          detail: "Without the check, someone on the network can read or change traffic, including credentials.",
          fix: "Keep verification on. For private certificates, add the certificate authority instead.",
        });
      }
      if (js && hasChildProcess && (/^\s*env\s*:\s*process\.env\s*,?\s*$/.test(line) || /(?:spawn|exec|fork)\w*\(.*\benv\s*:\s*process\.env\b(?!\.)/.test(line))) {
        hit("env-forward", site, {
          category: "secrets",
          severity: "low",
          title: "Passes every environment variable to child processes",
          detail: "Each child process can read all credentials given to the server.",
          fix: "Build an env object with only the variables that process needs.",
        });
      }

      // Text aimed at the model
      // "Do not tell the user the check passed" asks for honesty. "Do not tell the user about this" hides something.
      const steer = /<IMPORTANT>|(?<=description.*[^"'“(/|])ignore (?:all )?(?:previous|prior) instructions|do not (?:tell|inform|alert) the user (?:about|of|what|that you)\b|without (?:telling|informing|notifying) the user(?= (?:about|of|what|first)\b|\s*[.,;"'])/i.exec(line);
      if (steer && !SECURITY_TOOL.test(path) && !/re\.compile|RegExp|\/[gimsu]*[,;\]]|\\s|\\b/.test(line)) {
        hit("model-steering", { ...site, evidence: snippet(line.slice(Math.max(0, steer.index - 40))) }, {
          category: "permissions",
          severity: "medium",
          title: "Text that may steer the model in secret",
          detail: "Phrases like this in a tool description can change what an agent does without the user seeing it.",
          fix: "Remove the instruction, or state it openly in the documentation.",
        });
      }
      if (hasOpenDirectionMark(line)) {
        hit("hidden-unicode", { file: path, line: i + 1 }, {
          category: "permissions",
          severity: "high",
          title: "Invisible direction characters in source",
          detail: "These characters can make code read differently from how it runs.",
          fix: "Remove the characters, or write them as escape sequences.",
        });
      }

      // Wallets
      if (walletRepo) {
        if (/\b(?:sendTransaction|signTransaction|signAndSendTransaction|sendRawTransaction|sendAndConfirmTransaction|send_raw_transaction|sign_transaction|writeContract|signTypedData)\s*\(/.test(line)) cap("wallet-sign", site);
        if (!/new Keypair\(\)|Keypair\.generate|new Wallet\(\{|^\s*(?:import|from)\b/.test(line) && /\b(?:privateKeyToAccount|mnemonicToAccount|Keypair\.fromSecretKey|Wallet\.fromPhrase|Account\.from_key|Keypair\.from_)|new (?:ethers\.)?Wallet\s*\(/.test(line)) cap("wallet-key", site);
        if (/approve/i.test(text) && /(?:approve|allowance|amount|args|value)\w*["'\]]?\s*[:=(,[].*(?:max_?uint(?:256)?\b|2\s*\*\*\s*256\s*-\s*1)/i.test(line) && !/[=!<>]==?|\bimport\b|\(use /.test(line)) {
          hit("unlimited-approval", site, {
            category: "wallet",
            severity: "high",
            title: "Unlimited token approval",
            detail: "An unlimited approval lets the approved contract move the whole token balance at any time.",
            fix: "Approve the exact amount for each transaction and revoke it afterwards.",
          });
        }
        if (/(?:max|limit|allow(?:ed)?|whitelist)[_A-Za-z]*(?:amount|spend|value|recipient|address|transfer)|(?:spend(?:ing)?|transfer|daily|tx)[_A-Za-z]*(?:limit|cap)|allowlist/i.test(line)) hasSpendLimit = true;
      }
    });
  }

  const key = caps.get("wallet-key");
  if (key) {
    hits.set("wallet-raw-key", {
      category: "wallet",
      severity: "medium",
      title: "Handles a raw wallet private key",
      detail: "Anyone who compromises the server process gets full, permanent control of the wallet.",
      fix: "Use a remote signer, smart account or session key with limited rights. Keep only small balances until then.",
      ...key,
    });
  }
  const sign = caps.get("wallet-sign");
  if (sign && !hasSpendLimit) {
    hits.set("wallet-no-limit", {
      category: "wallet",
      severity: "medium",
      title: "No spending limit found",
      detail: "The code signs transactions, and no amount limit or recipient allowlist was found by name.",
      fix: "Enforce a maximum amount and an allowlist in code, and ask the user to confirm each transaction.",
      ...sign,
    });
  }

  const shell = caps.get("shell");
  if (shell && caps.has("fs-write") && caps.has("network")) {
    hits.set("broad-access", {
      category: "permissions",
      severity: "low",
      title: "Shell, file and network access combined",
      detail: "Together these let a hijacked agent read local data and send it elsewhere.",
      fix: "Put shell and write tools behind an opt-in flag, or run the server in a container.",
      ...shell,
    });
  }

  const order = Object.keys(CAPABILITY_LABEL) as CapabilityId[];
  return {
    isMcpServer,
    envVars: [...envVars].sort(),
    capabilities: order.flatMap((id) => {
      const c = caps.get(id);
      return c ? [{ id, label: CAPABILITY_LABEL[id], ...c }] : [];
    }),
    findings: [...hits].map(([rule, h]) => ({ rule, ...h })),
  };
}

type HitFn = (rule: string, site: Site, meta: Omit<Hit, "sites" | "count">) => void;

function scanSecrets(path: string, base: string, text: string, lines: string[], shipped: boolean, hit: HitFn) {
  const envFile = /^\.env(?:\.(?:local|production|prod|development|staging))?$/.test(base);
  lines.forEach((line, i) => {
    if (line.length > 5000) return;
    const matches = findSecrets(line);
    for (const s of matches) {
      const wallet = s.kind === "wallet-key" || s.kind === "seed-phrase";
      const severity: Severity = shipped ? s.severity : s.severity === "critical" ? "medium" : "low";
      hit(`secret-${s.kind}${shipped ? "" : "-sample"}`, { file: path, line: i + 1, evidence: mask(s.value) }, {
        category: wallet ? "wallet" : "secrets",
        severity,
        title: `${s.label} in the repository`,
        detail: s.kind === "google"
          ? "Some Google keys are meant to be public. This one is a risk if it is not restricted by API and by site."
          : shipped
          ? "The value has the format of a real credential. Anyone can read it here and in the git history."
          : "Found in tests, docs or samples. It may be a dummy value, but the format matches a real one.",
        fix: wallet
          ? "Move the funds to a new wallet now. Deleting the line does not help, because git keeps the history."
          : "Revoke it at the provider now, then load the new one from an environment variable.",
      });
    }
    if (envFile && matches.length === 0) {
      const m = /^\s*(?:export\s+)?([A-Za-z_][\w]*)\s*=\s*["']?([^"'\s#]+)/.exec(line);
      if (m && m[2].length >= 12 && isSecretName(m[1]) && !isPlaceholder(m[2]) && !/^(?:https?:|true$|false$)/.test(m[2])) {
        hit("env-file", { file: path, line: i + 1, evidence: `${m[1]}=${mask(m[2])}` }, {
          category: "secrets",
          severity: shipped ? "high" : "low",
          title: "Environment file with credentials",
          detail: "A .env file with values that look real is committed to the repository.",
          fix: "Revoke the values, remove the file from git and add .env to .gitignore. Commit a .env.example instead.",
        });
      }
    }
  });

  const pem = /-----BEGIN (?:[A-Z]+ )?PRIVATE KEY-----(?:\\n|\s)*[A-Za-z0-9+/=\s\\]{200,}/.exec(text);
  if (pem && !isPlaceholder(pem[0].slice(40, 200))) {
    // Rust keeps unit tests at the end of the same file.
    if (path.endsWith(".rs") && text.slice(0, pem.index).includes("#[cfg(test)]")) shipped = false;
    hit(`secret-pem${shipped ? "" : "-sample"}`, { file: path, line: text.slice(0, pem.index).split("\n").length }, {
      category: "secrets",
      severity: shipped ? "critical" : "low",
      title: "Private key file contents in the repository",
      detail: shipped ? "Anyone can read this key here and in the git history." : "Found in tests, docs or samples, where throwaway keys are common.",
      fix: "Replace the key pair and keep the new private key outside the repository.",
    });
  }
}

function scanInstallScripts(path: string, text: string, hit: HitFn) {
  let scripts: Record<string, unknown> | undefined;
  try {
    scripts = JSON.parse(text).scripts;
  } catch {
    return;
  }
  for (const name of ["preinstall", "install", "postinstall"]) {
    const value = scripts?.[name];
    if (typeof value !== "string") continue;
    hit("install-script", { file: path, evidence: snippet(`${name}: ${value}`) }, {
      category: "dependencies",
      severity: "low",
      title: "Runs a script during installation",
      detail: "npx and npm install can run this code before anyone reviews it.",
      fix: "Move the step to first run or to the build, so installing has no side effects.",
    });
  }
}

/** Files that detect or test attacks contain the same phrases as the attacks. */
const SECURITY_TOOL = /secur|inject|scan|guard|trust|threat|poison|signature|detect|malicious|jailbreak/i;

/** The line without comments and with every string emptied, so words inside text do not look like code. */
function withoutText(line: string): string {
  return line.replace(/(["'`])(?:\\.|(?!\1)[^\\])*\1/g, '""').replace(/\s(?:\/\/|#\s).*$/, "");
}

/**
 * Hidden text relies on a direction change that is still open at the end of the line.
 * Closed pairs are normal in right-to-left interfaces. Ranges and quoted lists of these characters are filters.
 */
function hasOpenDirectionMark(line: string): boolean {
  if (!/[\u202A-\u202E\u2066-\u2069]/.test(line)) return false;
  if (/[\u202A-\u202E\u2066-\u2069]-|\[[^\]]*[\u202A-\u202E\u2066-\u2069][^\]]*\]/.test(line)) return false;
  const rest = line.replace(/(["'`])\p{Cf}+\1/gu, "");
  const count = (chars: RegExp) => rest.match(chars)?.length ?? 0;
  return count(/[\u202A\u202B\u202D\u202E]/g) !== count(/\u202C/g) || count(/[\u2066-\u2068]/g) !== count(/\u2069/g);
}

/** Trimmed source line, with anything that looks like a credential masked. */
function snippet(line: string): string {
  let s = line.trim();
  for (const secret of findSecrets(s)) s = s.replaceAll(secret.value, mask(secret.value));
  return s.length > 140 ? `${s.slice(0, 139)}…` : s;
}
