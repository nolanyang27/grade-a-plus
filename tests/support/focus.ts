import type { Page } from "@playwright/test";

export const LOST = "nothing has focus";

/** What's wrong with where the keyboard is now: lost, no ring, off the screen, or covered. Null when it's fine. */
export const focusProblem = (page: Page): Promise<string | null> =>
  page.evaluate((lost) => {
    const el = document.activeElement as HTMLElement;
    if (!el || el === document.body) return lost;
    const name = `${el.tagName.toLowerCase()} "${(el.ariaLabel ?? el.textContent ?? "").trim().slice(0, 40)}"`;
    // For the check that Tab reaches everything: this one has been reached.
    delete el.dataset.waiting;
    if (el.tabIndex > 0) return `${name} jumps the order`;
    // Answer choices hide the radio button and outline the whole row.
    const shown = el.matches(".sr-only") ? (el.closest("label") ?? el) : el;
    const style = getComputedStyle(shown);
    if (style.outlineStyle === "none" || parseFloat(style.outlineWidth) < 2)
      return `${name} has no focus ring`;
    const box = shown.getBoundingClientRect();
    const [left, right] = [Math.max(box.left, 0), Math.min(box.right, innerWidth)];
    const [top, bottom] = [Math.max(box.top, 0), Math.min(box.bottom, innerHeight)];
    if (right <= left || bottom <= top) return `${name} is off the screen`;
    const uncovered = [0.1, 0.5, 0.9].some((y) =>
      [0.1, 0.5, 0.9].some((x) => {
        const hit = document.elementFromPoint(left + (right - left) * x, top + (bottom - top) * y);
        return shown.contains(hit) || hit?.contains(shown);
      }),
    );
    return uncovered ? null : `${name} is covered`;
  }, LOST);
