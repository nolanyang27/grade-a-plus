/**
 * Where the site lives now, when this request came to one of its old addresses. MOVED_FROM lists those addresses, and
 * SITE_URL is the new one. Either missing means the site hasn't moved, and nothing changes.
 */
export function movingTo(host: string | null | undefined): URL | null {
  const site = process.env.SITE_URL;
  const old = (process.env.MOVED_FROM ?? "")
    .split(",")
    .map((h) => h.trim().toLowerCase())
    .filter(Boolean);
  if (!host || !site || !old.includes(host.toLowerCase())) return null;
  const to = new URL(site);
  return to.host === host.toLowerCase() ? null : to;
}
