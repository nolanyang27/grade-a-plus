"use client";
import { useRouter } from "next/navigation";
import { useEffect, useRef } from "react";
import { useHash } from "./use-hash";

/** Follows a #comment-123 link: loads older comments if it isn't on the page yet, then scrolls to it once. */
export function FindComment({ all }: { all: string | null }) {
  const hash = useHash();
  const router = useRouter();
  const found = useRef("");
  useEffect(() => {
    if (!/^comment-\d+$/.test(hash) || found.current === hash) return;
    const comment = document.getElementById(hash);
    if (comment) {
      found.current = hash;
      comment.scrollIntoView({ block: "center" });
    } else if (all) router.replace(`${all}#${hash}`, { scroll: false });
  }, [hash, all, router]);
  return null;
}
