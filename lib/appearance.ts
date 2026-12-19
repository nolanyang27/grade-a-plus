/** Applies a theme and motion choice to the page right away. The server does the same from cookies on the next load. */
export function applyAppearance(theme: "system" | "light" | "dark", reduceMotion: boolean | null) {
  const { dataset } = document.documentElement;
  if (theme === "system") delete dataset.theme;
  else dataset.theme = theme;
  if (reduceMotion === null) delete dataset.motion;
  else dataset.motion = reduceMotion ? "reduce" : "full";
}
