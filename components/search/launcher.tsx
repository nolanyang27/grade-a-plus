"use client";
import { Search } from "lucide-react";
import { useCallback, useEffect, useRef, useState, type ComponentType } from "react";
import { useToast } from "@/components/ui/toast";
import type { PaletteProps } from "./palette";

/** The button and the shortcut. The palette's code and the index load the first time it opens. */
export function SearchLauncher({ courses }: { courses: string[] }) {
  const [Palette, setPalette] = useState<ComponentType<PaletteProps>>();
  const [open, setOpen] = useState(false);
  const loading = useRef(false);
  const toast = useToast();

  const toggle = useCallback(async () => {
    setOpen((was) => !was);
    if (Palette || loading.current) return;
    loading.current = true;
    try {
      const { SearchPalette } = await import("./palette");
      setPalette(() => SearchPalette); // `open` already says whether it's still wanted.
    } catch {
      setOpen(false);
      toast("Search didn't load. Check your connection and try again.");
    }
    loading.current = false;
  }, [Palette, toast]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key.toLowerCase() !== "k" || !(e.metaKey || e.ctrlKey) || e.altKey || e.shiftKey) return;
      e.preventDefault();
      if (!e.repeat) void toggle();
    };
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [toggle]);

  return (
    <>
      <button
        type="button"
        onClick={() => void toggle()}
        aria-haspopup="dialog"
        aria-keyshortcuts="Meta+K Control+K"
        className="text-muted hover:text-text flex h-11 min-w-11 items-center justify-center gap-2 px-3"
      >
        <Search size={18} strokeWidth={1.5} aria-hidden />
        <span className="max-md:sr-only">Search</span>
      </button>
      {Palette && <Palette open={open} onClose={() => setOpen(false)} courses={courses} />}
    </>
  );
}
