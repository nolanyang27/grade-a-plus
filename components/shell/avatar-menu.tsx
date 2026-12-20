"use client";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useRef } from "react";
import { signOut } from "@/app/actions/account";
import { clearDrafts } from "@/lib/drafts";
import { useReportProblem } from "./report-problem";

const ITEM = "flex min-h-11 w-full items-center px-4 text-left hover:bg-surface";

export function AvatarMenu({ nickname, isAdmin }: { nickname: string; isAdmin: boolean }) {
  const ref = useRef<HTMLDetailsElement>(null);
  const path = usePathname();
  const report = useReportProblem();
  useEffect(() => {
    if (ref.current) ref.current.open = false;
  }, [path]);
  useEffect(() => {
    const close = (e: Event) => {
      const menu = ref.current;
      if (!menu?.open) return;
      if (e instanceof KeyboardEvent) {
        if (e.key !== "Escape") return;
        menu.querySelector("summary")?.focus();
      } else if (menu.contains(e.target as globalThis.Node)) return;
      menu.open = false;
    };
    document.addEventListener("keydown", close);
    document.addEventListener("pointerdown", close);
    return () => {
      document.removeEventListener("keydown", close);
      document.removeEventListener("pointerdown", close);
    };
  }, []);
  return (
    <>
      <details ref={ref} className="relative">
        <summary
          aria-label={`Account menu for ${nickname}`}
          className="grid size-11 list-none place-items-center [&::-webkit-details-marker]:hidden"
        >
          <span
            aria-hidden
            className="border-control text-13 grid size-8 place-items-center rounded-full border font-semibold"
          >
            {nickname.charAt(0).toUpperCase()}
          </span>
        </summary>
        <div className="rounded-card bg-bg shadow-float absolute right-0 z-40 mt-1 w-56 overflow-hidden border py-1">
          <p className="text-13 text-muted truncate border-b px-4 pt-2 pb-3">{nickname}</p>
          <Link href="/settings" className={ITEM}>
            Settings
          </Link>
          <Link href="/groups" className={ITEM}>
            Groups
          </Link>
          <button
            type="button"
            aria-haspopup="dialog"
            className={ITEM}
            onClick={() => {
              const menu = ref.current!;
              menu.open = false;
              menu.querySelector("summary")?.focus(); // The dialog gives focus back to whatever had it.
              void report.start();
            }}
          >
            Report a problem
          </button>
          {isAdmin && (
            <Link href="/admin" className={ITEM}>
              Admin
            </Link>
          )}
          <form action={signOut} onSubmit={clearDrafts} className="border-t">
            <button className={ITEM}>Sign out</button>
          </form>
        </div>
      </details>
      {report.dialog}
    </>
  );
}
