"use client";
import { Moon, Sun } from "lucide-react";
import { saveAppearance } from "@/app/actions/account";
import { useToast } from "@/components/ui/toast";
import { applyAppearance } from "@/lib/appearance";
import { NOT_SAVED } from "@/lib/messages";

export function ThemeToggle() {
  const toast = useToast();
  const flip = async () => {
    const { theme, motion } = document.documentElement.dataset;
    const dark = theme ? theme === "dark" : matchMedia("(prefers-color-scheme: dark)").matches;
    const next = dark ? "light" : "dark";
    const reduceMotion = motion ? motion === "reduce" : null;
    const still = reduceMotion ?? matchMedia("(prefers-reduced-motion: reduce)").matches;
    const apply = () => applyAppearance(next, reduceMotion);
    // A short crossfade, in browsers that have it.
    if (still || !document.startViewTransition) apply();
    else document.startViewTransition(apply);
    // Settings shows the same choice, so it keeps up when it's open.
    dispatchEvent(new CustomEvent("theme", { detail: next }));
    const result = await saveAppearance({ theme: next, reduceMotion }).catch(() => ({ error: NOT_SAVED }));
    if ("error" in result) toast(result.error);
  };
  return (
    <button
      type="button"
      onClick={flip}
      aria-label="Switch between light and dark"
      className="press text-muted hover:text-text grid size-11 shrink-0 place-items-center"
    >
      <Sun size={20} strokeWidth={1.5} aria-hidden className="hidden dark:block" />
      <Moon size={20} strokeWidth={1.5} aria-hidden className="dark:hidden" />
    </button>
  );
}
