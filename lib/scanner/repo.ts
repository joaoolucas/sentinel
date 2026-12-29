/** Accepts owner/repo or a github.com URL. Nothing else is ever requested. */
export function parseRepo(input: string): { owner: string; name: string } | null {
  const m = /^(?:(?:https?:\/\/)?(?:www\.)?github\.com\/|git@github\.com:)?([A-Za-z0-9](?:[A-Za-z0-9-]{0,38}))\/([\w.-]{1,100}?)(?:\.git)?(?:[/?#].*)?$/.exec(input.trim());
  if (!m || m[2] === "." || m[2] === "..") return null;
  return { owner: m[1], name: m[2] };
}
