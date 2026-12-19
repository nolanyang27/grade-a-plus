import { useEffect, useRef } from "react";

/**
 * When a screen changes, moves focus to it and brings it to the top. On a phone the unit header would otherwise push
 * half the game off the screen.
 */
export function useFocusOnMount<T extends HTMLElement>() {
  const ref = useRef<T>(null);
  useEffect(() => {
    ref.current?.focus({ preventScroll: true });
    ref.current?.closest("[data-game]")?.scrollIntoView({ block: "start" });
  }, []);
  return ref;
}
