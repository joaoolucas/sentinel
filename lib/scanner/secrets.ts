import type { Severity } from "./types";

export interface SecretMatch {
  kind: string;
  label: string;
  value: string;
  severity: Severity;
}

const PATTERNS: { kind: string; label: string; re: RegExp; severity: Severity }[] = [
  { kind: "aws", label: "AWS access key", re: /\bAKIA[0-9A-Z]{16}\b/, severity: "critical" },
  { kind: "github", label: "GitHub token", re: /\b(?:gh[pousr]_[A-Za-z0-9]{36}|github_pat_[A-Za-z0-9_]{82})\b/, severity: "critical" },
  { kind: "anthropic", label: "Anthropic API key", re: /\bsk-ant-(?:api|admin)\d{2}-[\w-]{80,}/, severity: "critical" },
  { kind: "openai", label: "OpenAI API key", re: /\bsk-(?:proj|svcacct)-[\w-]{40,}|\bsk-[A-Za-z0-9]{20}T3BlbkFJ[A-Za-z0-9]{20}\b/, severity: "critical" },
  { kind: "stripe", label: "Stripe live key", re: /\b[sr]k_live_[0-9A-Za-z]{24,}\b/, severity: "critical" },
  { kind: "slack", label: "Slack token", re: /\bxox[bpars]-\d{8,}-[\w-]{20,}/, severity: "critical" },
  { kind: "npm", label: "npm token", re: /\bnpm_[A-Za-z0-9]{36}\b/, severity: "critical" },
  { kind: "huggingface", label: "Hugging Face token", re: /\bhf_[A-Za-z]{34}\b/, severity: "critical" },
  { kind: "telegram", label: "Telegram bot token", re: /\b\d{8,10}:AA[\w-]{33}\b/, severity: "critical" },
  // Google keys are often browser keys that are meant to be public, so they rate lower.
  { kind: "google", label: "Google API key", re: /\bAIza[\w-]{35}(?![\w-])/, severity: "medium" },
];

const WALLET_KEY =
  /(?:private[_-]?key|secret[_-]?key|wallet[_-]?key|signer[_-]?key|\bpk)["']?\s*[:=]\s*["'`]?((?:0x)?[0-9a-fA-F]{64})\b/i;
const MNEMONIC =
  /(?:mnemonic|seed[_-]?phrase|recovery[_-]?phrase)["']?\s*[:=]\s*["'`]?((?:[a-z]{3,8} ){11}(?:(?:[a-z]{3,8} ){12})?[a-z]{3,8})\b/i;

/**
 * First 16 digits of keys published in documentation: Hardhat and Anvil, Ganache, web3.js and web3.py.
 * A prefix is enough, because docs often carry edited copies.
 */
const PUBLIC_KEYS = new Set([
  "ac0974bec39a17e3",
  "59c6995e998f97a5",
  "5de4111afa1a4b94",
  "4f3edf983ac636a6",
  "4c0883a69102937d",
  "b25c7db31feed912",
]);

const PLACEHOLDER =
  /example|placeholder|your|dummy|fake|sample|redacted|changeme|replace|insert|test(?:ing)?[-_]|x{4,}|\*{3,}|\.{3}|1234567|abcdef(?!\d)|deadbeef|<[^>]+>/i;

export function isPlaceholder(value: string): boolean {
  const v = value.trim();
  if (!v || /^\$\{?[\w:.-]+\}?$/.test(v) || /^\$\{.*\}$/.test(v) || /^%\w+%$/.test(v)) return true;
  if (PLACEHOLDER.test(v)) return true;
  return v.length >= 16 && new Set(v.toLowerCase()).size < 8;
}

export function findSecrets(text: string): SecretMatch[] {
  const found: SecretMatch[] = [];
  for (const { kind, label, re, severity } of PATTERNS) {
    const m = re.exec(text);
    if (m && !isPlaceholder(m[0])) found.push({ kind, label, value: m[0], severity });
  }

  const key = WALLET_KEY.exec(text)?.[1];
  if (key && new Set(key.toLowerCase()).size >= 8 && !PUBLIC_KEYS.has(key.toLowerCase().replace(/^0x/, "").slice(0, 16))) {
    found.push({ kind: "wallet-key", label: "Wallet private key", value: key, severity: "critical" });
  }
  const phrase = MNEMONIC.exec(text)?.[1];
  // Real phrases rarely repeat words. This also skips "test test ... junk".
  if (phrase && new Set(phrase.split(" ")).size >= 10) {
    found.push({ kind: "seed-phrase", label: "Wallet seed phrase", value: phrase, severity: "critical" });
  }
  return found;
}

export function mask(value: string): string {
  const shown = value.length >= 20 ? value.slice(0, 4) : "";
  return `${shown}${"•".repeat(8)}`;
}

const SECRET_NAME = /(?:api[_-]?key|token|secret|passw(?:or)?d|private[_-]?key|mnemonic|seed[_-]?phrase|credential|auth)/i;
export const isSecretName = (name: string) => SECRET_NAME.test(name);
const WALLET_NAME = /(?:private[_-]?key|mnemonic|seed[_-]?phrase|wallet[_-]?key|signer[_-]?key|keypair)/i;
/** API, SSH, TLS and app signing keys are not wallet keys. */
const NOT_WALLET = /api|ssh|tls|ssl|jwt|github|gitlab|app[_-]?private|rsa|pem|snowflake|google|gcp|firebase/i;
export const isWalletSecretName = (name: string) => WALLET_NAME.test(name) && !NOT_WALLET.test(name);
