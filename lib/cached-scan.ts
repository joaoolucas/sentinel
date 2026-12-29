import { unstable_cache } from "next/cache";
import { scanRepo } from "./scanner";

const cached = unstable_cache((owner: string, repo: string) => scanRepo(owner, repo), ["scan-v1"], { revalidate: 3600 });

/** One scan per repository per hour, shared by the report page and the badge. Failed scans are not cached. */
export const cachedScan = (owner: string, repo: string) => cached(owner.toLowerCase(), repo.toLowerCase());
