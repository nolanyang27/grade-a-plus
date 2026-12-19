"use client";
import { Check, List } from "lucide-react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useState } from "react";
import { Dialog } from "@/components/ui/dialog";
import { MasteryIcon } from "@/components/ui/mastery";
import type { Level } from "@/lib/learning/mastery";

type Item = { slug: string; number: string; title: string; level?: Level; reviewed: boolean };

export function TopicList({ base, topics }: { base: string; topics: Item[] }) {
  const path = usePathname();
  const [open, setOpen] = useState(false);
  const row =
    "flex min-h-11 items-center gap-3 rounded-btn px-3 py-2 text-muted hover:bg-surface hover:text-text aria-[current]:bg-surface aria-[current]:font-semibold aria-[current]:text-text";
  const list = (
    <ul className="-mx-3 space-y-0.5" onClick={() => setOpen(false)}>
      <li>
        <Link href={base} aria-current={path === base ? "page" : undefined} className={row}>
          Overview
        </Link>
      </li>
      {topics.map((t) => (
        <li key={t.slug}>
          <Link
            href={`${base}/${t.slug}`}
            prefetch
            aria-current={path === `${base}/${t.slug}` ? "page" : undefined}
            className={row}
          >
            <MasteryIcon level={t.level} size={16} />
            <span className="min-w-0 flex-1">
              {t.number} {t.title}
            </span>
            {t.reviewed && (
              <Check size={16} strokeWidth={1.5} role="img" aria-label="Reviewed" className="shrink-0" />
            )}
          </Link>
        </li>
      ))}
    </ul>
  );
  return (
    <div className="no-print">
      <button type="button" className="btn mb-6 lg:hidden" onClick={() => setOpen(true)}>
        <List size={18} strokeWidth={1.5} aria-hidden /> Topics
      </button>
      <Dialog open={open} onClose={() => setOpen(false)} title="Topics">
        {list}
      </Dialog>
      <nav aria-label="Topics" className="sticky top-(--below-header) hidden lg:block">
        {list}
      </nav>
    </div>
  );
}
