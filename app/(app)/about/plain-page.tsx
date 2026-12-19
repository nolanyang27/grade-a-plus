import type { ReactNode } from "react";

/** Shared layout for the four policy pages: one readable column of text. */
export function PlainPage({
  title,
  draft = false,
  children,
}: {
  title: string;
  draft?: boolean;
  children: ReactNode;
}) {
  return (
    <div className="page">
      <article className="text-17 [&_h2]:text-20 max-w-xl [&_h2]:mt-10 [&_h2]:mb-3 [&_li]:mt-2 [&_p]:mt-3 [&_ul]:mt-3 [&_ul]:list-disc [&_ul]:pl-5">
        <h1 className="text-28">{title}</h1>
        {draft && (
          <p role="note" className="text-15 border-y py-3">
            <strong className="font-semibold">This is a draft.</strong> A parent or adviser still needs to
            review it. Last changed December 19, 2026.
          </p>
        )}
        {children}
      </article>
    </div>
  );
}
