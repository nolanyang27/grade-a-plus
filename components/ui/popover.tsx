"use client";
import { useEffect, useId, useRef, useState, type ReactNode } from "react";

/** Opens on click, tap, or Enter. Closes on Escape, an outside click, or a second click. */
export function Popover({
  label,
  children,
  className,
  trigger,
}: {
  label?: string;
  trigger: ReactNode;
  children: ReactNode;
  className?: string;
}) {
  const [open, setOpen] = useState(false);
  const [shift, setShift] = useState(0);
  const root = useRef<HTMLSpanElement>(null);
  const panel = useRef<HTMLSpanElement>(null);
  const id = useId();
  useEffect(() => {
    if (!open) return;
    const box = panel.current!.getBoundingClientRect();
    const over = box.right - document.documentElement.clientWidth + 16;
    setShift(over > 0 ? -over : box.left < 16 ? 16 - box.left : 0);
    const close = (e: Event) => {
      const inside = root.current?.contains(e.target as globalThis.Node);
      if (e instanceof KeyboardEvent ? e.key !== "Escape" : inside) return;
      // The panel is about to go away, and focus would go with it.
      if (e instanceof KeyboardEvent && inside) root.current?.querySelector("button")?.focus();
      setOpen(false);
    };
    document.addEventListener("keydown", close);
    document.addEventListener("pointerdown", close);
    return () => {
      document.removeEventListener("keydown", close);
      document.removeEventListener("pointerdown", close);
      setShift(0);
    };
  }, [open]);
  return (
    <span ref={root} className="relative inline-block">
      <button
        type="button"
        aria-expanded={open}
        aria-controls={id}
        aria-label={label}
        onClick={() => setOpen(!open)}
        className={className}
      >
        {trigger}
      </button>
      {open && (
        <span
          id={id}
          ref={panel}
          style={{ transform: `translateX(${shift}px)` }}
          className="rounded-card bg-bg text-15 shadow-float absolute top-full left-0 z-30 mt-2 block w-72 max-w-[calc(100vw-32px)] border p-4 text-left font-sans font-normal whitespace-normal"
        >
          {children}
        </span>
      )}
    </span>
  );
}
