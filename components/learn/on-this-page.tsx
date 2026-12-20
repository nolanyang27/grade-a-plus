"use client";
import { ChevronDown } from "lucide-react";
import { useEffect, useRef, useState, type ReactNode } from "react";
import { progressAt, sectionAt } from "@/lib/learning/reading";

type Item = { id: string; label: string };

/** Moves with the page. The browser does it where it can (see `.reading-progress`), and the effect below elsewhere. */
const Bar = ({ className }: { className: string }) => (
  <div aria-hidden className={`bg-border overflow-hidden ${className}`}>
    <div className="reading-progress bg-accent h-full" />
  </div>
);

function List({
  sections,
  active,
  onPick,
}: {
  sections: Item[];
  active: number;
  onPick: (id: string) => void;
}) {
  const list = useRef<HTMLOListElement>(null);
  useEffect(() => {
    const place = () => {
      // Leaving the page takes the list away before the last of these runs.
      if (!list.current) return;
      const row = list.current.children[active] as HTMLElement | undefined;
      const mark = list.current.parentElement!.firstElementChild as HTMLElement;
      const box = list.current.parentElement!.parentElement!;
      if (!row?.offsetHeight) return;
      mark.style.transform = `translateY(${row.offsetTop}px)`;
      mark.style.height = `${row.offsetHeight}px`;
      mark.style.opacity = "1";
      // Never `scrollIntoView`, which would move the page too.
      const over = row.offsetTop + row.offsetHeight + 48 - box.clientHeight;
      if (row.offsetTop - 48 < box.scrollTop) box.scrollTop = row.offsetTop - 48;
      else if (over > box.scrollTop) box.scrollTop = over;
    };
    // Also runs when the phone's list opens, the panel gets shorter, or a font or new width rewraps a name.
    const watch = new ResizeObserver(place);
    watch.observe(list.current!);
    watch.observe(list.current!.closest(".section-list")!);
    return () => watch.disconnect();
  }, [active]);
  return (
    <div className="section-list relative min-h-24 flex-1 overflow-y-auto p-2">
      <div className="relative">
        <span
          aria-hidden
          className="rounded-card bg-bg pointer-events-none absolute inset-x-0 top-0 border opacity-0 transition-[transform,height] duration-200 ease-out"
        />
        <ol ref={list} className="relative">
          {sections.map((s, i) => (
            <li key={s.id}>
              <a
                href={`#${s.id}`}
                aria-current={i === active ? "location" : undefined}
                onClick={() => onPick(s.id)}
                className={`group rounded-card hover:text-accent flex min-h-11 items-center gap-3 px-3 py-2 wrap-anywhere -outline-offset-2 pointer-fine:min-h-10 ${i === active ? "text-accent font-semibold" : i < active ? "text-muted" : ""}`}
              >
                <span
                  aria-hidden
                  className={`size-2 shrink-0 rounded-full transition-transform duration-200 ${i === active ? "bg-accent scale-140" : i < active ? "bg-accent opacity-40" : "bg-control opacity-50"}`}
                />
                <span className="min-w-0">{s.label}</span>
              </a>
            </li>
          ))}
        </ol>
      </div>
    </div>
  );
}

/** Where you are on a Learn page: a panel beside the text, or a slim bar above it on a small screen. */
export function OnThisPage({
  sections,
  minutes,
  topics,
}: {
  sections: Item[];
  minutes: number;
  topics: ReactNode;
}) {
  const [active, setActive] = useState(0);
  const root = useRef<HTMLDivElement>(null);
  const menu = useRef<HTMLDetailsElement>(null);
  const panel = useRef<HTMLElement>(null);
  const jumpTo = useRef<(id: string) => void>(() => {});

  useEffect(() => {
    const headings = sections.map((s) => document.getElementById(s.id)!);
    const text = document.querySelector<HTMLElement>("[data-sections]")!;
    const bars = root.current!.querySelectorAll<HTMLElement>(".reading-progress");
    let frame = 0;
    /** The section just jumped to, and where that left the page. It can be too near the bottom to reach the top. */
    let jump: { to: number; y?: number } | null = null;
    const update = () => {
      frame = 0;
      if (!root.current || !panel.current) return;
      const y = scrollY;
      const box = text.getBoundingClientRect();
      const bottom = parseFloat(getComputedStyle(document.documentElement).scrollPaddingBottom) || 0;
      const start = box.top + y;
      const end = box.bottom + y - innerHeight + bottom;
      for (const bar of bars) {
        bar.style.transform = `scaleX(${progressAt(y, start, end)})`;
        // The browser's own version needs sections taller than the screen.
        bar.style.animation = end <= start ? "none" : "";
      }
      // Near the end of the page the footer comes up. The panel gets shorter instead of sliding off the top.
      const top = parseFloat(getComputedStyle(panel.current).top);
      const room = root.current.getBoundingClientRect().bottom - top;
      panel.current.style.maxHeight = room < innerHeight - top - 32 ? `${room}px` : "";
      if (jump && Math.abs(y - (jump.y ??= y)) > 2) jump = null;
      const margin = parseFloat(getComputedStyle(headings[0]!).scrollMarginTop);
      const starts = headings.map((h) => h.getBoundingClientRect().top + y - margin);
      setActive(jump ? jump.to : sectionAt(y, starts, document.documentElement.scrollHeight - innerHeight));
    };
    const queue = () => {
      frame ||= requestAnimationFrame(update);
    };
    const go = (id: string) => {
      const to = sections.findIndex((s) => s.id === id);
      if (to >= 0) jump = { to };
      queue();
    };
    jumpTo.current = go;
    const onHash = () => go(location.hash.slice(1));
    const close = (e: Event) => {
      const open = menu.current?.open && menu.current;
      if (!open) return;
      if (e instanceof KeyboardEvent) {
        if (e.key !== "Escape") return;
        open.querySelector("summary")!.focus();
      } else if (open.contains(e.target as Node)) return;
      open.open = false;
    };
    onHash();
    addEventListener("scroll", queue, { passive: true });
    addEventListener("resize", queue);
    addEventListener("hashchange", onHash);
    document.addEventListener("keydown", close);
    document.addEventListener("pointerdown", close);
    return () => {
      cancelAnimationFrame(frame);
      removeEventListener("scroll", queue);
      removeEventListener("resize", queue);
      removeEventListener("hashchange", onHash);
      document.removeEventListener("keydown", close);
      document.removeEventListener("pointerdown", close);
    };
  }, [sections]);

  const pick = (id: string) => {
    if (menu.current) menu.current.open = false;
    jumpTo.current(id);
  };
  /** At the top of the page the bar sits lower, so its list has less room above the phone's tabs. */
  const fit = () => {
    const list = menu.current!.querySelector("nav")!;
    list.style.maxHeight = `${innerHeight - menu.current!.getBoundingClientRect().bottom - 72}px`;
  };
  const about = `${sections.length} sections, about ${minutes} min read`;
  const body = (
    <>
      <List sections={sections} active={active} onPick={pick} />
      <details className="shrink-0 border-t">
        <summary className="flex min-h-11 list-none items-center justify-between px-5 -outline-offset-2 [&::-webkit-details-marker]:hidden">
          Topics
          <ChevronDown size={16} strokeWidth={1.5} aria-hidden className="[[open]>summary>&]:rotate-180" />
        </summary>
        <div className="max-h-[40vh] overflow-y-auto px-2 pb-2">{topics}</div>
      </details>
    </>
  );
  return (
    <div ref={root} className="no-print bg-bg sticky top-(--header) z-10 -mx-(--gutter) lg:static lg:mx-0">
      <details ref={menu} onToggle={fit} className="relative lg:hidden">
        <summary className="flex h-12 list-none items-center gap-3 px-(--gutter) -outline-offset-2 [&::-webkit-details-marker]:hidden">
          <span className="sr-only">On this page:</span>
          <span className="min-w-0 flex-1 truncate font-semibold">{sections[active]?.label}</span>
          <ChevronDown size={18} strokeWidth={1.5} aria-hidden className="[[open]>summary>&]:rotate-180" />
        </summary>
        <nav
          aria-label="On this page"
          className="bg-surface shadow-float absolute inset-x-0 top-full flex max-h-[calc(100dvh-12rem)] flex-col overflow-y-auto border-b"
        >
          <p className="text-muted border-b px-5 py-3">{about}</p>
          {body}
        </nav>
      </details>
      <Bar className="h-1 lg:hidden" />
      <nav
        ref={panel}
        aria-label="On this page"
        className="rounded-card bg-surface sticky top-(--below-header) hidden max-h-[calc(100dvh-var(--header)-3rem)] flex-col overflow-y-auto border lg:flex"
      >
        <div className="px-5 pt-5 pb-3">
          <p className="text-17 font-semibold">On this page</p>
          <p className="text-13 text-muted mt-1">{about}</p>
          <Bar className="mt-3 h-1.5 rounded-full" />
        </div>
        {body}
      </nav>
    </div>
  );
}
