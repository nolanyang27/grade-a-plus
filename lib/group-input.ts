import "server-only";
import { isProfane, normalize } from "@/lib/community/text";

export function checkGroupName(raw: string): { name: string } | { error: string } {
  const name = normalize(raw).replace(/\n+/g, " ");
  const length = [...name].length;
  if (length < 2 || length > 40) return { error: "Group names are 2 to 40 characters." };
  if (isProfane(name)) return { error: "Pick a different group name." };
  return { name };
}

/** Codes are 8 letters and numbers. Spaces, dashes, and lowercase are fine. */
export function cleanCode(raw: string): string | null {
  const code = raw.replace(/[\s-]/g, "").toUpperCase();
  return /^[A-Z0-9]{8}$/.test(code) ? code : null;
}
