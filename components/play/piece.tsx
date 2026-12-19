import { Check, X } from "lucide-react";
import type { ComponentProps, KeyboardEvent, ReactNode } from "react";

export type Mark = "right" | "wrong" | undefined;

const LOOK = {
  right: "border-accent bg-accent-soft",
  wrong: "border-danger",
  none: "border-control hover:border-text aria-pressed:border-text aria-pressed:bg-text aria-pressed:text-bg",
};

/** Something you pick in a game. It stays focusable when locked, so the keyboard never loses its place. */
export function Piece({
  mark,
  locked,
  onClick,
  children,
  className = "",
  ...rest
}: { mark?: Mark; locked?: boolean; children: ReactNode } & Omit<ComponentProps<"button">, "disabled">) {
  return (
    <button
      type="button"
      aria-disabled={locked || undefined}
      onClick={locked ? undefined : onClick}
      className={`rounded-card flex min-h-11 w-full items-center gap-2 border px-3 py-2 text-left transition-colors duration-150 aria-disabled:cursor-default ${LOOK[mark ?? "none"]} ${className}`}
      {...rest}
    >
      <span className="min-w-0 flex-1 break-words">{children}</span>
      {mark === "right" && (
        <Check size={18} strokeWidth={1.5} className="text-accent shrink-0" role="img" aria-label="Right" />
      )}
      {mark === "wrong" && (
        <X size={18} strokeWidth={1.5} className="text-danger shrink-0" role="img" aria-label="Wrong" />
      )}
    </button>
  );
}

/** Arrow keys step through the buttons in a group, and number keys press the one with that number. */
export function gameKeys(e: KeyboardEvent<HTMLElement>) {
  if (e.ctrlKey || e.metaKey || e.altKey) return;
  const numbered = e.currentTarget.querySelector<HTMLElement>(`[data-key="${CSS.escape(e.key)}"]`);
  if (numbered) {
    e.preventDefault();
    numbered.focus();
    if (!e.repeat) numbered.click();
    return;
  }
  const step = { ArrowDown: 1, ArrowRight: 1, ArrowUp: -1, ArrowLeft: -1 }[e.key];
  if (!step) return;
  const buttons = [...e.currentTarget.querySelectorAll("button")];
  const at = buttons.indexOf(e.target as HTMLButtonElement);
  e.preventDefault();
  buttons[(at + step + buttons.length) % buttons.length]!.focus();
}
