/* eslint-disable @next/next/no-img-element -- Already sized. <Image> would send its script to signed-in students too, since home is the same route. */
import type { StaticImageData } from "next/image";
import Link from "next/link";
import { Footer, Wordmark } from "@/components/shell/shell";
import dark from "./shots/hero-dark.webp";
import dark640 from "./shots/hero-dark-640.webp";
import dark960 from "./shots/hero-dark-960.webp";
import light from "./shots/hero-light.webp";
import light640 from "./shots/hero-light-640.webp";
import light960 from "./shots/hero-light-960.webp";

const ALT =
  "The Grade A+ page for APUSH Unit 6, The Gilded Age. It shows 4 of 12 topics Proficient, tabs for Learn, Practice, Play, and Community, and the start of the notes for topic 6.2, Big business.";

/** The browser picks the smallest copy that's sharp at its width, so a phone doesn't download the laptop one. */
const picture = (sizes: StaticImageData[]) => ({
  src: sizes.at(-1)!.src,
  srcSet: sizes.map((s) => `${s.src} ${s.width}w`).join(", "),
  sizes: "(min-width: 1024px) 50vw, 100vw",
  width: sizes.at(-1)!.width,
  height: sizes.at(-1)!.height,
});

export function Landing() {
  return (
    <div className="flex min-h-dvh flex-col">
      <header className="wrap flex h-(--header) items-center">
        <Wordmark />
      </header>
      <main className="wrap grid flex-1 items-center gap-12 py-8 lg:grid-cols-[1fr_1.1fr]">
        <div>
          <h1 className="text-28 sm:text-40 max-w-lg">
            Study for your Bellarmine classes. Actually know it.
          </h1>
          <p className="text-17 text-muted mt-5 max-w-md">
            Study guides, practice questions, flashcards and games for honors and AP courses.
          </p>
          <Link href="/sign-in" className="btn btn-primary text-17 mt-8 px-6">
            Sign in or create an account
          </Link>
          <p className="text-13 text-muted mt-3">Use your @bcp.org email.</p>
        </div>
        {/* Gray with a shimmer until the picture arrives, like the rest of the site while it loads. */}
        <div className="rounded-card skeleton overflow-hidden border">
          <img
            {...picture([light640, light960, light])}
            alt={ALT}
            loading="eager"
            fetchPriority="high"
            className="relative z-10 block h-auto w-full dark:hidden"
          />
          {/* Lazy, so the theme that hides it never downloads it. */}
          <img
            {...picture([dark640, dark960, dark])}
            alt={ALT}
            loading="lazy"
            className="relative z-10 hidden h-auto w-full dark:block"
          />
        </div>
      </main>
      <Footer />
    </div>
  );
}
