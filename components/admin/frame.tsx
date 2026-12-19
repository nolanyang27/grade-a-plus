import Link from "next/link";
import type { ReactNode } from "react";

const TABS = [
  ["/admin", "Queue"],
  ["/admin/requests", "Requests"],
  ["/admin/feedback", "Feedback"],
  ["/admin/students", "Students"],
  ["/admin/announcements", "Announcements"],
  ["/admin/content", "Content"],
  ["/admin/log", "Log"],
] as const;

/** Every admin page: links to the others, then a title that can take focus after an action. */
export function Frame({
  path,
  title,
  children,
}: {
  path: (typeof TABS)[number][0];
  title: string;
  children: ReactNode;
}) {
  return (
    <div className="page max-w-3xl">
      <nav aria-label="Admin" className="flex flex-wrap gap-x-5">
        {TABS.map(([href, label]) => (
          <Link
            key={href}
            href={href}
            aria-current={href === path ? "page" : undefined}
            className="text-muted hover:text-text aria-[current]:border-accent aria-[current]:text-text flex h-11 items-center border-b-2 border-transparent aria-[current]:font-semibold"
          >
            {label}
          </Link>
        ))}
      </nav>
      <h1 id="admin-title" tabIndex={-1} className="text-28 mt-6">
        {title}
      </h1>
      {children}
    </div>
  );
}
