import Link from "next/link";
import type { ReactNode } from "react";
import { SearchButton } from "@/components/search/search";
import { ABOUT_LINKS, NOT_AFFILIATED } from "@/lib/about";
import { draftOwner, type User } from "@/lib/auth";
import { AvatarMenu } from "./avatar-menu";
import { Drafts } from "./drafts";
import { BottomTabs, TopLinks } from "./nav";
import { ThemeToggle } from "./theme-toggle";

export const Wordmark = () => (
  <span className="text-20 font-semibold tracking-tight whitespace-nowrap md:text-[1.625rem]">
    Bell<span className="text-accent">curve</span>
  </span>
);

/** Signed-out pages only. Signed in, the same links are in Settings. */
export function Footer() {
  return (
    <footer className="text-13 text-muted wrap flex flex-wrap items-center justify-between gap-x-8">
      <nav aria-label="About this site" className="flex flex-wrap gap-x-5">
        {ABOUT_LINKS.map(([href, label]) => (
          <Link key={href} href={href} className="hover:text-text inline-flex min-h-11 items-center">
            {label}
          </Link>
        ))}
      </nav>
      <p className="pb-3 lg:pb-0">{NOT_AFFILIATED}</p>
    </footer>
  );
}

export function Shell({ user, children }: { user: User; children: ReactNode }) {
  return (
    <>
      <Drafts owner={draftOwner(user)} />
      <a
        href="#main"
        className="rounded-btn bg-bg sr-only z-50 px-4 py-3 focus:not-sr-only focus:fixed focus:top-2 focus:left-2"
      >
        Skip to content
      </a>
      <header className="no-print bg-bg sticky top-0 z-20 border-b">
        <div className="wrap flex h-(--header) items-center gap-1 md:gap-2">
          <Link href="/" aria-label="Bellcurve home" className="mr-2 flex h-11 items-center md:mr-6">
            <Wordmark />
          </Link>
          <TopLinks />
          <div className="flex-1" />
          <SearchButton />
          <ThemeToggle />
          <AvatarMenu nickname={user.nickname} isAdmin={user.isAdmin} />
        </div>
      </header>
      <main id="main" className="min-h-[calc(100dvh-var(--header))] flex-1">
        {children}
      </main>
      <div className="h-16 md:hidden" aria-hidden />
      <BottomTabs />
    </>
  );
}

/** For signed-out visitors reading the public pages. */
export function PlainShell({ children }: { children: ReactNode }) {
  return (
    <>
      <header className="border-b">
        <div className="wrap flex h-(--header) items-center">
          <Link href="/" aria-label="Bellcurve home" className="flex h-11 items-center">
            <Wordmark />
          </Link>
        </div>
      </header>
      <main id="main" className="min-h-[calc(100dvh-var(--header))] flex-1">
        {children}
      </main>
      <Footer />
    </>
  );
}
