/* eslint-disable @next/next/no-img-element -- getImageProps gives these the same optimized files as <Image>. */
import { getImageProps } from "next/image";
import { Footer, Wordmark } from "@/components/shell/shell";
import dark from "@/public/landing-dark.png";
import light from "@/public/landing-light.png";

export function Landing() {
  const alt =
    "A Grade A+ study guide from a made-up sample course. The unit Salt and union shows 2 of 4 topics Proficient and tabs for Learn, Practice, Play, and Community, above the start of the notes for topic 1.2, The River Compact.";
  // Home is the same route, so using <Image> here would send its script to signed-in students too.
  const image = (src: typeof light) =>
    getImageProps({ src, alt, sizes: "(min-width: 1024px) 540px, 100vw" }).props;
  return (
    <div className="flex min-h-dvh flex-col">
      <header className="mx-auto flex h-16 w-full max-w-[1040px] items-center px-5">
        <Wordmark />
      </header>
      <main className="mx-auto grid w-full max-w-[1040px] flex-1 items-center gap-12 px-5 py-8 lg:grid-cols-[1fr_1.1fr]">
        <div>
          <h1 className="text-28 sm:text-40 max-w-lg">
            Study for your Bellarmine classes. Actually know it.
          </h1>
          <p className="text-17 text-muted mt-5 max-w-md">
            Study guides, practice questions, flashcards and games for honors and AP courses. Every fact
            sourced and checked.
          </p>
          <a href="/auth/microsoft" className="btn btn-primary text-17 mt-8 px-6">
            Continue with Microsoft
          </a>
          <p className="text-13 text-muted mt-3">
            Use your @bcp.org Outlook account.{" "}
            <a href="/sign-in" className="link">
              Other ways to sign in
            </a>
          </p>
        </div>
        <div className="rounded-card overflow-hidden border">
          <img
            {...image(light)}
            alt={alt}
            loading="eager"
            fetchPriority="high"
            className="block dark:hidden"
          />
          <img {...image(dark)} alt={alt} className="hidden dark:block" />
        </div>
      </main>
      <Footer />
    </div>
  );
}
