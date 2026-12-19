"use client";
import { Ellipsis } from "lucide-react";
import { useEffect, useRef, type Ref } from "react";

/** The "…" button on a comment. Closes on a choice, Escape, or a click elsewhere. */
export function Menu({
  label,
  items,
  buttonRef,
}: {
  label: string;
  items: { text: string; onSelect: () => void }[];
  buttonRef: Ref<HTMLElement>;
}) {
  const ref = useRef<HTMLDetailsElement>(null);
  useEffect(() => {
    const close = (e: Event) => {
      const menu = ref.current;
      if (!menu?.open) return;
      if (e instanceof KeyboardEvent) {
        if (e.key !== "Escape") return;
        menu.querySelector("summary")?.focus();
      } else if (menu.contains(e.target as globalThis.Node)) return;
      menu.open = false;
    };
    document.addEventListener("keydown", close);
    document.addEventListener("pointerdown", close);
    return () => {
      document.removeEventListener("keydown", close);
      document.removeEventListener("pointerdown", close);
    };
  }, []);
  return (
    <details ref={ref} className="relative -my-2.5 -mr-3 shrink-0">
      <summary
        ref={buttonRef}
        aria-label={label}
        className="text-muted hover:text-text grid size-11 cursor-pointer list-none place-items-center [&::-webkit-details-marker]:hidden"
      >
        <Ellipsis size={18} strokeWidth={1.5} aria-hidden />
      </summary>
      <div className="rounded-card bg-bg shadow-float absolute right-0 z-10 w-36 overflow-hidden border py-1">
        {items.map((item) => (
          <button
            key={item.text}
            type="button"
            className="hover:bg-surface flex min-h-11 w-full items-center px-4 text-left -outline-offset-2"
            onClick={() => {
              ref.current!.open = false;
              item.onSelect();
            }}
          >
            {item.text}
          </button>
        ))}
      </div>
    </details>
  );
}
