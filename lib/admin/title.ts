import "server-only";
import type { Metadata } from "next";
import { requireAdmin } from "@/lib/auth";

/** A page's title is sent even when the page answers 404, so it needs the same check. */
export async function adminTitle(title: string): Promise<Metadata> {
  await requireAdmin();
  return { title };
}
