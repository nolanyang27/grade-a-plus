"use client";
import { Search, X } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useCallback, useEffect, useEffectEvent, useId, useRef, useState, type KeyboardEvent } from "react";
import { createSearch, type Group } from "@/lib/search/engine";
import { plural } from "@/lib/format";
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

const OPTION =
  "rounded-btn aria-selected:bg-surface aria-selected:outline-control flex min-h-11 cursor-pointer items-center justify-between gap-4 px-2 py-2 aria-selected:outline";
const SHORT_LIST = 5;
/** One line in the list: a result, or the row that shows the rest of its group. */
type Row = { type: DocType; doc?: SearchDoc };
const keyOf = ({ type, doc }: Row) => `${type}:${doc?.id ?? ""}`;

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
  /** The row they moved to. Null until they move, which means the top one. */
  const [picked, setPicked] = useState<string | null>(null);
  const [groups, setGroups] = useState<Group[]>(() => search.search(""));
  const [expanded, setExpanded] = useState<DocType[]>([]);
  const [status, setStatus] = useState<"loading" | "ready" | "failed">("loading");
  const latest = useRef("");

  const loadAll = useCallback(
    () =>
      Promise.allSettled(courses.map(load)).then((results) => {
        setStatus(results.some((r) => r.status === "rejected") ? "failed" : "ready");
        setGroups(search.search(latest.current));
      }),
    [courses],
  );
  useEffect(() => void loadAll(), [loadAll]);

  const asked = query.trim() !== "";
  const total = groups.reduce((sum, g) => sum + g.docs.length, 0);
  const rows: Row[] = groups.flatMap(({ type, docs }) => {
    // One extra result takes no more room than a row saying so.
    const all = !asked || expanded.includes(type) || docs.length <= SHORT_LIST + 1;
    const shown: Row[] = (all ? docs : docs.slice(0, SHORT_LIST)).map((doc) => ({ type, doc }));
    return all ? shown : [...shown, { type }];
  });
  // Found by name, not by place, because a course that loads late can add results above it.
  const active = Math.max(
    0,
    rows.findIndex((row) => keyOf(row) === picked),
  );
  const current = rows[active];
  const optionId = (index: number) => `${id}-option-${index}`;

  const keepInView = useEffectEvent(() => {
    if (picked) document.getElementById(optionId(active))?.scrollIntoView({ block: "nearest" });
  });
  useEffect(() => keepInView(), [groups]);

  function change(next: string) {
    latest.current = next;
    setQuery(next);
    setGroups(search.search(next));
    setPicked(null);
    setExpanded([]);
    list.current?.scrollTo(0, 0);
  }
  function move(to: number) {
    if (!rows.length) return;
    const next = (to + rows.length) % rows.length;
    setPicked(keyOf(rows[next]!));
    document.getElementById(optionId(next))?.scrollIntoView({ block: "nearest" });
  }
  /** The first new result takes the row's place, so it ends up selected. */
  function showAll(type: DocType) {
    setExpanded([...expanded, type]);
    const doc = groups.find((g) => g.type === type)?.docs[SHORT_LIST];
    setPicked(keyOf({ type, doc }));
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
      if (current.doc) {
        opened(current.doc);
        router.push(current.doc.href);
      } else showAll(current.type);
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
          aria-expanded={rows.length > 0}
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
            {rows.map(({ type, doc }, at) => {
              if (type !== g.type) return null;
              const option = {
                id: optionId(at),
                role: "option",
                "aria-selected": at === active,
                onMouseMove: () => at !== active && setPicked(keyOf({ type, doc })),
                className: OPTION,
              };
              if (!doc)
                return (
                  <div key="more" {...option} onClick={() => showAll(type)}>
                    <span className="text-muted">Show all {g.docs.length}</span>
                  </div>
                );
              return (
                <Link
                  key={doc.id}
                  {...option}
                  href={doc.href}
                  prefetch={false}
                  tabIndex={-1}
                  onClick={(e) => {
                    if (!(e.metaKey || e.ctrlKey || e.shiftKey)) opened(doc);
                  }}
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
        {total > 0 && asked && <span className="sr-only">{plural(total, "result")}</span>}
        {total === 0 && status !== "loading" && (
          <p className="px-4 py-6">
            Nothing matches &ldquo;{query.trim()}&rdquo;.{" "}
            {courses.length ? "Try a shorter word." : "There are no courses to search yet."}
          </p>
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
