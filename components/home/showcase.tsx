"use client";
/* eslint-disable @next/next/no-img-element -- Already sized. <Image> would add its script to this page. */
import { useEffect, useState } from "react";

export type Slide = {
  label: string;
  alt: string;
  light: { src: string; width: number; height: number };
  dark: { src: string; width: number; height: number };
};

const EVERY = 4000;

/** Moves through the slides on its own until the student picks one, hovers, or focuses it. Holds still for anyone who
 * turned motion off. */
export function Showcase({ slides }: { slides: Slide[] }) {
  const [shown, setShown] = useState(0);
  const [picked, setPicked] = useState(false);
  const [paused, setPaused] = useState(false);
  useEffect(() => {
    const motion = document.documentElement.dataset.motion;
    const still =
      motion === "reduce" || (motion !== "full" && matchMedia("(prefers-reduced-motion: reduce)").matches);
    if (picked || paused || still) return;
    const timer = setInterval(() => setShown((i) => (i + 1) % slides.length), EVERY);
    return () => clearInterval(timer);
  }, [picked, paused, slides.length]);
  const tallest = slides.reduce((a, b) =>
    b.light.height / b.light.width > a.light.height / a.light.width ? b : a,
  );
  return (
    <div
      onMouseEnter={() => setPaused(true)}
      onMouseLeave={() => setPaused(false)}
      onFocus={() => setPaused(true)}
      onBlur={() => setPaused(false)}
    >
      <div role="tablist" aria-label="Examples" className="flex gap-1 sm:gap-2">
        {slides.map((s, i) => (
          <button
            key={s.label}
            type="button"
            role="tab"
            id={`example-tab-${i}`}
            aria-selected={i === shown}
            aria-controls="example-panel"
            tabIndex={i === shown ? 0 : -1}
            onClick={() => {
              setShown(i);
              setPicked(true);
            }}
            onKeyDown={(e) => {
              const step = e.key === "ArrowRight" ? 1 : e.key === "ArrowLeft" ? -1 : 0;
              if (!step) return;
              e.preventDefault();
              const next = (i + step + slides.length) % slides.length;
              setShown(next);
              setPicked(true);
              document.getElementById(`example-tab-${next}`)?.focus();
            }}
            className={`btn text-13 sm:text-15 px-3 ${i === shown ? "border-text" : "btn-quiet text-muted"}`}
          >
            {s.label}
          </button>
        ))}
      </div>
      <div
        id="example-panel"
        role="tabpanel"
        aria-labelledby={`example-tab-${shown}`}
        className="rounded-card bg-bg relative mt-4 overflow-hidden border"
        style={{ aspectRatio: `${tallest.light.width} / ${tallest.light.height}` }}
      >
        {slides.map((s, i) => (
          <div
            key={s.label}
            aria-hidden={i !== shown}
            className={`absolute inset-0 transition-opacity duration-500 ${i === shown ? "opacity-100" : "opacity-0"}`}
          >
            <img
              {...s.light}
              alt={i === shown ? s.alt : ""}
              loading="lazy"
              decoding="async"
              className="block h-auto w-full dark:hidden"
            />
            <img
              {...s.dark}
              alt={i === shown ? s.alt : ""}
              loading="lazy"
              decoding="async"
              className="hidden h-auto w-full dark:block"
            />
          </div>
        ))}
      </div>
    </div>
  );
}
