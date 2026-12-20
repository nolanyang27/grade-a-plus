import { Check } from "lucide-react";
import Link from "next/link";
import type { ReactNode } from "react";
import { OnThisPage } from "@/components/learn/on-this-page";
import { MasteryIcon } from "@/components/ui/mastery";
import type { Unit } from "@/lib/content/types";
import type { UnitState } from "@/lib/state";
import { topicName } from "@/lib/format";

const ROW =
  "flex min-h-11 items-center gap-3 rounded-btn px-3 py-2 text-muted -outline-offset-2 hover:text-text aria-[current]:font-semibold aria-[current]:text-text";

/** A Learn page: its text, and the panel that shows where you are in it. */
export function LearnFrame({
  base,
  unit,
  state,
  current,
  sections,
  minutes,
  children,
}: {
  base: string;
  unit: Unit;
  state: UnitState;
  /** The topic that's open. None on the study guide. */
  current?: string;
  sections: { id: string; label: string }[];
  minutes: number;
  children: ReactNode;
}) {
  const topics = (
    <ul>
      <li>
        <Link href={base} aria-current={current ? undefined : "page"} className={ROW}>
          Study guide
        </Link>
      </li>
      {unit.cheatSheet && (
        <li>
          <Link href={base.replace(/learn$/, "cheat-sheet")} className={ROW}>
            Cheat sheet
          </Link>
        </li>
      )}
      {unit.topics.map((t) => (
        <li key={t.id}>
          <Link
            href={`${base}/${t.slug}`}
            aria-current={current === t.id ? "page" : undefined}
            className={ROW}
          >
            <MasteryIcon level={state.mastery[t.id]} size={16} />
            <span className="min-w-0 flex-1">{topicName(t)}</span>
            {state.reviewed.includes(t.id) && (
              <Check size={16} strokeWidth={1.5} role="img" aria-label="Reviewed" className="shrink-0" />
            )}
          </Link>
        </li>
      ))}
    </ul>
  );
  return (
    <div className="learn wrap pb-24 lg:grid lg:grid-cols-[300px_minmax(0,1fr)] lg:gap-14 lg:pt-10 xl:grid-cols-[340px_minmax(0,1fr)] xl:gap-20 print:block">
      {/* Only the id and name, because the browser gets whatever is passed here. */}
      <OnThisPage
        sections={sections.map(({ id, label }) => ({ id, label }))}
        minutes={minutes}
        topics={topics}
      />
      <article className="enter min-w-0 pt-6 lg:pt-0">{children}</article>
    </div>
  );
}
