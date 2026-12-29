import { createGunzip } from "node:zlib";
import { Readable } from "node:stream";
import { extract } from "tar-stream";
import type { SourceFile } from "./types";

export class ScanError extends Error {
  constructor(
    readonly code: "invalid" | "not-found" | "too-large" | "unavailable",
    message: string,
  ) {
    super(message);
  }
}

const MAX_DOWNLOAD = 60 * 1024 * 1024;
const MAX_UNPACKED = 600 * 1024 * 1024;
const MAX_KEPT = 48 * 1024 * 1024;
const MAX_FILE = 512 * 1024;
const MAX_DATA_FILE = 128 * 1024;
const MAX_LOCKFILE = 6 * 1024 * 1024;
const MAX_FILES = 8000;

const LOCKFILE = /(?:^|\/)(?:package-lock\.json|pnpm-lock\.yaml|yarn\.lock|bun\.lock|uv\.lock|poetry\.lock|Cargo\.lock)$/;
const WANTED =
  /\.(?:[cm]?[jt]sx?|py|go|rs|java|kt|cs|rb|php|json|ya?ml|toml|md|sh|pem|key)$|(?:^|\/)(?:\.env[\w.]*|go\.mod|requirements\.txt|Dockerfile)$/i;
const DATA = /\.(?:json|ya?ml|md)$/i;
const SKIP = /(?:^|\/)(?:node_modules|vendor|third_party|dist|\.yarn)\//;

export interface RepoFiles {
  commit: string | null;
  files: SourceFile[];
  truncated: boolean;
}

/** Streams the public tarball and keeps only readable source in memory. Nothing is executed or written to disk. */
export async function downloadRepo(owner: string, name: string, timeoutMs = 60_000): Promise<RepoFiles> {
  const signal = AbortSignal.timeout(timeoutMs);
  let res: Response;
  try {
    res = await fetch(`https://codeload.github.com/${owner}/${name}/tar.gz/HEAD`, { signal, cache: "no-store" });
  } catch {
    throw new ScanError("unavailable", "GitHub did not answer in time. Try again in a minute.");
  }
  if (res.status === 404) throw new ScanError("not-found", "No public repository was found at that address.");
  if (!res.ok || !res.body) throw new ScanError("unavailable", `GitHub answered with status ${res.status}. Try again in a minute.`);

  const files: SourceFile[] = [];
  let commit: string | null = null;
  let downloaded = 0;
  let unpacked = 0;
  let kept = 0;
  let truncated = false;

  const source = Readable.fromWeb(res.body as import("node:stream/web").ReadableStream);
  const gunzip = createGunzip();
  const tar = extract();
  const tooLarge = new ScanError("too-large", "This repository is too large to scan here (over 60 MB compressed).");

  source.on("data", (chunk: Buffer) => {
    downloaded += chunk.length;
    if (downloaded > MAX_DOWNLOAD) source.destroy(tooLarge);
  });
  let head = Buffer.alloc(0);
  gunzip.on("data", (chunk: Buffer) => {
    unpacked += chunk.length;
    if (unpacked > MAX_UNPACKED) gunzip.destroy(tooLarge);
    // git archive stores the commit in the first pax header.
    if (commit === null && head.length < 1024) {
      head = Buffer.concat([head, chunk.subarray(0, 1024)]);
      commit = /comment=([0-9a-f]{40})/.exec(head.toString("latin1"))?.[1] ?? null;
    }
  });

  try {
    source.on("error", (e) => gunzip.destroy(e));
    gunzip.on("error", (e) => tar.destroy(e));
    source.pipe(gunzip).pipe(tar);

    for await (const entry of tar) {
      const { name: full, size = 0, type } = entry.header;
      const path = full.slice(full.indexOf("/") + 1);
      const limit = LOCKFILE.test(path) ? MAX_LOCKFILE : DATA.test(path) && !path.endsWith("package.json") ? MAX_DATA_FILE : MAX_FILE;
      const wanted = type === "file" && size > 0 && size <= limit && !SKIP.test(path) && (WANTED.test(path) || LOCKFILE.test(path));
      const overBudget = kept + size > MAX_KEPT || files.length >= MAX_FILES;
      if (wanted && overBudget) truncated = true;
      if (!wanted || overBudget) {
        entry.resume();
        continue;
      }
      const chunks: Buffer[] = [];
      for await (const chunk of entry) chunks.push(chunk as Buffer);
      kept += size;
      files.push({ path, text: Buffer.concat(chunks).toString("utf8") });
    }
  } catch (e) {
    if (e instanceof ScanError) throw e;
    if (signal.aborted) throw new ScanError("too-large", "This repository is too large to download within a minute.");
    throw new ScanError("unavailable", "The download from GitHub was interrupted. Try again in a minute.");
  } finally {
    source.destroy();
    gunzip.destroy();
  }
  return { commit, files, truncated };
}
