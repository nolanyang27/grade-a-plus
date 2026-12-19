"use client";
import { BookOpen, LayoutDashboard, Trophy } from "lucide-react";
import Link from "next/link";
import { usePathname } from "next/navigation";

const LINKS = [
  { href: "/", label: "Dashboard", icon: LayoutDashboard, match: /^\/$/ },
  { href: "/courses", label: "Courses", icon: BookOpen, match: /^\/(courses|c|review)(\/|$)/ },
  { href: "/leaderboard", label: "Leaderboard", icon: Trophy, match: /^\/leaderboard/ },
];

export function TopLinks() {
  const path = usePathname();
  return (
    <nav aria-label="Main" className="hidden items-center gap-2 md:flex">
      {LINKS.map((l) => (
        <Link
          key={l.href}
          href={l.href}
          aria-current={l.match.test(path) ? "page" : undefined}
          data-label={l.label}
          className="nav-link hold text-17 text-muted hover:text-text aria-[current]:text-text relative flex h-11 flex-col items-center justify-center px-3 aria-[current]:font-semibold"
        >
          {l.label}
        </Link>
      ))}
    </nav>
  );
}

export function BottomTabs() {
  const path = usePathname();
  return (
    <nav
      aria-label="Main"
      className="no-print bg-bg fixed inset-x-0 bottom-0 z-20 grid grid-cols-3 border-t pb-[env(safe-area-inset-bottom)] md:hidden"
    >
      {LINKS.map((l) => (
        <Link
          key={l.href}
          href={l.href}
          aria-current={l.match.test(path) ? "page" : undefined}
          className="text-13 text-muted aria-[current]:text-text flex h-14 flex-col items-center justify-center gap-0.5 aria-[current]:font-semibold"
        >
          <l.icon size={20} strokeWidth={1.5} aria-hidden />
          {l.label}
        </Link>
      ))}
    </nav>
  );
}
