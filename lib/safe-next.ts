/** Only same-origin relative paths are allowed, so a sign-in link can't send anyone to another site. */
export function safeNext(next: unknown): string {
  // Control characters and backslashes are rejected because browsers may normalize them into "//".
  if (typeof next !== "string" || !/^\/(?![/\\])[^\\\u0000-\u001f\u007f]*$/.test(next) || next.length > 500)
    return "/";
  const url = new URL(next, "https://local.invalid");
  if (url.origin !== "https://local.invalid" || /^\/(auth|sign-in)(\/|$)/.test(url.pathname)) return "/";
  const path = url.pathname + url.search + url.hash;
  // "/..//evil.com" normalizes to "//evil.com", so the result is checked too, not only the input.
  return path.startsWith("//") ? "/" : path;
}

/** Exactly one "@", the school domain, and no "+" alias (which would be a second account for the same inbox). */
export const isAllowedEmail = (email: unknown, domain = "bcp.org") => {
  if (typeof email !== "string") return false;
  const parts = email.toLowerCase().split("@");
  return parts.length === 2 && parts[1] === domain && /^[a-z0-9._'-]+$/.test(parts[0]!);
};
