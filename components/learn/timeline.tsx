import Link from "next/link";
import { Popover } from "@/components/ui/popover";

type Event = { id: string; date: string; text: string; href: string; label: string; done: boolean };

const year = (date: string) => /^(\d{4})/.exec(date)?.[1] ?? date;
const full = (date: string) => {
  const m = /^(\d{4})-(\d{2})(?:-(\d{2}))?$/.exec(date);
  if (!m) return date;
  return new Date(Date.UTC(+m[1]!, +m[2]! - 1, +(m[3] ?? 1))).toLocaleDateString("en-US", {
    timeZone: "UTC",
    year: "numeric",
    month: "long",
    ...(m[3] && { day: "numeric" }),
  });
};

/**
 * A row that scrolls sideways. Padding below leaves room for the popover inside the scroll area. Paper can't scroll or
 * open anything, so it gets a plain list.
 */
export function Timeline({ events }: { events: Event[] }) {
  return (
    <>
      <div
        className="no-print -mx-5 overflow-x-auto px-5"
        tabIndex={0}
        role="region"
        aria-label="Timeline, scrolls sideways"
      >
        <ol className="flex w-max min-w-full pt-6 pb-44">
          {events.map((e) => (
            <li key={e.id} className="relative w-28 shrink-0">
              <span aria-hidden className="border-control absolute top-[21px] right-0 left-0 border-t" />
              <Popover
                label={`${full(e.date)}: ${e.text}`}
                className="relative grid size-11 place-items-center"
                trigger={
                  <span
                    className={`size-3 rounded-full border-2 ${e.done ? "border-accent bg-accent" : "border-text bg-bg"}`}
                  />
                }
              >
                <span className="num text-13 text-muted block">{full(e.date)}</span>
                <span className="mt-1 block">{e.text}</span>
                <Link href={e.href} className="link mt-2 inline-flex min-h-11 items-center">
                  {e.label}
                </Link>
              </Popover>
              <span aria-hidden className="num text-13 text-muted block pl-2.5">
                {year(e.date)}
              </span>
            </li>
          ))}
        </ol>
      </div>
      <ul className="mt-3 hidden space-y-1 print:block">
        {events.map((e) => (
          <li key={e.id} className="grid grid-cols-[10rem_1fr] gap-x-3">
            <span className="num">{full(e.date)}</span>
            {e.text}
          </li>
        ))}
      </ul>
    </>
  );
}
