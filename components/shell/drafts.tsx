"use client";
import { useEffect } from "react";
import { watchDrafts } from "@/lib/drafts";

export function Drafts({ owner }: { owner: string }) {
  useEffect(() => watchDrafts(owner), [owner]);
  return null;
}
