import { redirect } from "next/navigation";
import { parseRepo } from "@/lib/scanner/repo";

/** Lets the scan form work before JavaScript has loaded. */
export function GET(request: Request) {
  const repo = parseRepo(new URL(request.url).searchParams.get("repo") ?? "");
  redirect(repo ? `/r/${repo.owner}/${repo.name}` : "/");
}
