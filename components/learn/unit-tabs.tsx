"use client";
import Link from "next/link";
import { usePathname } from "next/navigation";

export function UnitTabs({ base }: { base: string }) {
  const path = usePathname();
  return (
    <nav aria-label="Unit" className="no-print mt-6 -mb-px flex gap-6 overflow-x-auto border-b">
      {["Learn", "Practice", "Play", "Community"].map((label) => {
        const href = `${base}/${label.toLowerCase()}`;
        return (
          <Link
            key={label}
            href={href}
            prefetch
            aria-current={path.startsWith(href) ? "page" : undefined}
            data-label={label}
            className="hold text-muted hover:text-text aria-[current]:border-accent aria-[current]:text-text flex h-11 flex-col items-center justify-center border-b-2 border-transparent transition-colors aria-[current]:font-semibold"
          >
            {label}
          </Link>
        );
      })}
    </nav>
  );
}
