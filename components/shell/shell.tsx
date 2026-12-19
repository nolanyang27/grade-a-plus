import Link from "next/link";
import type { ReactNode } from "react";
import { SearchButton } from "@/components/search/search";
import { draftOwner, type User } from "@/lib/auth";
import { AvatarMenu } from "./avatar-menu";
import { Drafts } from "./drafts";
import { BottomTabs, TopLinks } from "./nav";
import { ReportProblemLink } from "./report-problem";

export const Wordmark = () => (
  <span className="text-17 font-semibold tracking-tight">
    Grade A<span className="text-accent">+</span>
  </span>
);

export function Footer({ signedIn = false }: { signedIn?: boolean }) {
  return (
    <footer className="text-13 text-muted mx-auto w-full max-w-[1040px] px-5 py-8">
      <nav aria-label="About this site" className="flex flex-wrap gap-x-5">
        {[
          ["/privacy", "Privacy"],
          ["/terms", "Terms"],
          ["/community-guidelines", "Community guidelines"],
          ["/about", "About"],
        ].map(([href, label]) => (
          <Link key={href} href={href!} className="hover:text-text inline-flex min-h-11 items-center">
            {label}
          </Link>
        ))}
        {signedIn && <ReportProblemLink />}
      </nav>
      <p className="max-w-3xl">
        Not affiliated with Bellarmine College Preparatory or the College Board. AP® is a trademark registered
        by the College Board, which is not affiliated with, and does not endorse, this site.
      </p>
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
        <div className="mx-auto flex h-14 max-w-[1040px] items-center gap-2 px-5">
          <Link href="/" aria-label="Grade A+ home" className="mr-3 flex h-11 items-center">
            <Wordmark />
          </Link>
          <TopLinks />
          <div className="flex-1" />
          <SearchButton />
          <AvatarMenu nickname={user.nickname} isAdmin={user.isAdmin} />
        </div>
      </header>
      <main id="main" className="flex-1">
        {children}
      </main>
      <div className="no-print border-t">
        <Footer signedIn />
      </div>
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
        <div className="mx-auto flex h-14 max-w-[1040px] items-center px-5">
          <Link href="/" aria-label="Grade A+ home" className="flex h-11 items-center">
            <Wordmark />
          </Link>
        </div>
      </header>
      <main id="main" className="flex-1">
        {children}
      </main>
      <Footer />
    </>
  );
}
