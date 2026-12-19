const WAIT = 8000;
const SHOW = 2000;
let latest = 0;

/**
 * Waits for the topic page, then scrolls to the term and marks it for a moment. The browser's own `:target` style
 * only follows full page loads, not navigation inside the app.
 */
export function revealTerm(href: string) {
  const run = ++latest;
  const { pathname, hash } = new URL(href, location.origin);
  if (!hash) return;
  const giveUp = performance.now() + WAIT;
  const look = () => {
    if (run !== latest || performance.now() > giveUp) return;
    const row = location.pathname === pathname && document.getElementById(hash.slice(1));
    if (!row) return void requestAnimationFrame(look);
    row.scrollIntoView({ block: "center" });
    row.tabIndex = -1;
    row.focus({ preventScroll: true });
    row.dataset.found = "on";
    setTimeout(() => (row.dataset.found = "off"), SHOW);
  };
  requestAnimationFrame(look);
}
