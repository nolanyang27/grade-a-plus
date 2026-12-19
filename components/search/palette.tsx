"use client";
import { Search, X } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useCallback, useEffect, useId, useRef, useState, type KeyboardEvent } from "react";
import { createSearch, type Group } from "@/lib/search/engine";
import type { DocType, SearchDoc } from "@/lib/search/docs";
import { revealTerm } from "./reveal";

export type PaletteProps = { open: boolean; onClose: () => void; courses: string[] };

const GROUP_NAMES: Record<DocType, string> = {
  course: "Courses",
  unit: "Units",
  topic: "Topics",
  term: "Key terms",
  person: "People",
  event: "Events",
  page: "Pages",
};

// Kept for the life of the tab, so the index downloads once and then works offline.
const search = createSearch();
const loads = new Map<string, Promise<void>>();

function load(course: string): Promise<void> {
  let job = loads.get(course);
  if (!job) {
    job = fetch(`/api/search/${course}`).then(async (r) => {
      if (!r.ok) throw new Error(String(r.status));
      search.add((await r.json()) as SearchDoc[]);
    });
    job.catch(() => loads.delete(course));
    loads.set(course, job);
  }
  return job;
}

export function SearchPalette({ open, onClose, courses }: PaletteProps) {
  const dialog = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    if (open) dialog.current?.showModal();
    else dialog.current?.close();
  }, [open]);
  return (
    <dialog
      ref={dialog}
      aria-label="Search"
      onClose={onClose}
      onClick={(e) => e.target === e.currentTarget && onClose()}
      className="rounded-card bg-bg shadow-float mx-auto mt-[10dvh] w-[calc(100%-32px)] max-w-xl border p-0"
    >
      {open && <Panel courses={courses} onClose={onClose} />}
    </dialog>
  );
}

function Panel({ courses, onClose }: { courses: string[]; onClose: () => void }) {
  const router = useRouter();
  const id = useId();
  const list = useRef<HTMLDivElement>(null);
  const [query, setQuery] = useState("");
  const [active, setActive] = useState(0);
  const [groups, setGroups] = useState<Group[]>(() => search.search(""));
  const [status, setStatus] = useState<"loading" | "ready" | "failed">("loading");
  const latest = useRef("");

  const loadAll = useCallback(
    () =>
      Promise.allSettled(courses.map(load)).then((results) => {
        setStatus(results.some((r) => r.status === "rejected") ? "failed" : "ready");
        setGroups(search.search(latest.current));
        setActive(0);
      }),
    [courses],
  );
  useEffect(() => void loadAll(), [loadAll]);

  const docs = groups.flatMap((g) => g.docs);
  const current = docs[active];
  const optionId = (index: number) => `${id}-option-${index}`;

  function change(next: string) {
    latest.current = next;
    setQuery(next);
    setGroups(search.search(next));
    setActive(0);
    list.current?.scrollTo(0, 0);
  }
  function move(to: number) {
    if (!docs.length) return;
    const next = (to + docs.length) % docs.length;
    setActive(next);
    document.getElementById(optionId(next))?.scrollIntoView({ block: "nearest" });
  }
  function opened(doc: SearchDoc) {
    onClose();
    revealTerm(doc.href);
  }
  function onKeyDown(e: KeyboardEvent) {
    if (e.nativeEvent.isComposing) return;
    if (e.key === "ArrowDown") move(active + 1);
    else if (e.key === "ArrowUp") move(active - 1);
    else if (e.key === "Enter" && current) {
      opened(current);
      router.push(current.href);
    } else return;
    e.preventDefault();
  }

  return (
    <>
      <div className="flex items-center gap-3 border-b pl-4">
        <Search size={18} strokeWidth={1.5} aria-hidden className="text-muted shrink-0" />
        <input
          autoFocus
          type="text"
          role="combobox"
          aria-label="Search courses, topics, and terms"
          aria-expanded={docs.length > 0}
          aria-controls={`${id}-list`}
          aria-autocomplete="list"
          aria-activedescendant={current && optionId(active)}
          placeholder="Search courses, topics, and terms"
          autoComplete="off"
          autoCorrect="off"
          spellCheck={false}
          enterKeyHint="go"
          maxLength={100}
          value={query}
          onChange={(e) => change(e.target.value)}
          onKeyDown={onKeyDown}
          className="text-17 placeholder:text-muted h-14 min-w-0 flex-1 bg-transparent outline-none"
        />
        <button
          type="button"
          onClick={onClose}
          aria-label="Close search"
          className="text-muted hover:text-text grid size-14 shrink-0 place-items-center"
        >
          <X size={18} strokeWidth={1.5} aria-hidden />
        </button>
      </div>
      <div
        ref={list}
        id={`${id}-list`}
        role="listbox"
        aria-label="Results"
        className="max-h-[min(60dvh,28rem)] overflow-y-auto overscroll-contain"
      >
        {groups.map((g) => (
          <div key={g.type} role="group" aria-labelledby={`${id}-${g.type}`} className="px-2 pt-3 last:pb-2">
            <p id={`${id}-${g.type}`} className="text-13 text-muted px-2 pb-1">
              {GROUP_NAMES[g.type]}
            </p>
            {g.docs.map((doc) => {
              const at = docs.indexOf(doc);
              return (
                <Link
                  key={doc.id}
                  id={optionId(at)}
                  href={doc.href}
                  prefetch={false}
                  role="option"
                  aria-selected={at === active}
                  tabIndex={-1}
                  onMouseMove={() => at !== active && setActive(at)}
                  onClick={(e) => {
                    if (!(e.metaKey || e.ctrlKey || e.shiftKey)) opened(doc);
                  }}
                  className="rounded-btn aria-selected:bg-surface aria-selected:outline-control flex min-h-11 items-center justify-between gap-4 px-2 py-2 aria-selected:outline"
                >
                  <span className="min-w-0">{doc.title}</span>
                  {doc.context && <span className="text-13 text-muted shrink-0">{doc.context}</span>}
                </Link>
              );
            })}
          </div>
        ))}
      </div>
      <div role="status" className="text-muted">
        {docs.length > 0 && query.trim() && (
          <span className="sr-only">
            {docs.length} {docs.length === 1 ? "result" : "results"}
          </span>
        )}
        {docs.length === 0 && status !== "loading" && (
          <p className="px-4 py-6">Nothing matches &ldquo;{query.trim()}&rdquo;. Try a shorter word.</p>
        )}
        {status === "loading" && courses.length > 0 && <p className="text-13 px-4 py-3">Loading courses…</p>}
      </div>
      {status === "failed" && (
        <div className="text-13 flex flex-wrap items-center justify-between gap-3 border-t px-4 py-2">
          <p role="alert">Some courses didn&apos;t load, so results may be missing.</p>
          <button
            type="button"
            className="btn"
            onClick={() => {
              setStatus("loading");
              void loadAll();
            }}
          >
            Try again
          </button>
        </div>
      )}
    </>
  );
}
