import type { CapabilityId, Category } from "./scanner/types";

/** What each permission means if a prompt takes over the agent. */
export const CAPABILITY_INFO: Record<CapabilityId, { label: string; short: string; risk: string }> = {
  shell: { label: "Run shell commands", short: "Shell", risk: "Run any program with your user account." },
  eval: { label: "Run generated code", short: "Gen. code", risk: "Run code that nobody has reviewed." },
  "fs-write": { label: "Write or delete files", short: "Write", risk: "Change your code or delete your work." },
  "fs-read": { label: "Read files", short: "Read", risk: "Read keys, notes and source code." },
  network: { label: "Make network requests", short: "Network", risk: "Send what it read to someone else." },
  listen: { label: "Accept network connections", short: "Listen", risk: "Take commands from other programs or machines." },
  "wallet-key": { label: "Read a wallet private key", short: "Key", risk: "Copy the key and keep control of the wallet." },
  "wallet-sign": { label: "Sign blockchain transactions", short: "Sign", risk: "Move funds. Transfers cannot be undone." },
};

export const CATEGORY_EXPLAINED: Record<Category, string> = {
  secrets: "API keys, tokens, private keys and .env files left in the code.",
  permissions: "Shell commands built from variables, generated code, open ports and hidden instructions.",
  wallet: "Raw private keys, unlimited token approvals and missing spending limits.",
  dependencies: "Direct packages with published vulnerabilities in the OSV database, and install scripts.",
};
