const year = (date: string) => /^\d{4}(?=-)/.exec(date)?.[0] ?? date;

/** Every event in view, in order. A year with more than one is written once. */
export function Timeline({ events }: { events: { id: string; date: string; label: string }[] }) {
  return (
    <ol className="mt-4 print:mt-2">
      {events.map((e, i) => {
        const repeat = i > 0 && year(events[i - 1]!.date) === year(e.date);
        return (
          <li
            key={e.id}
            className="grid break-inside-avoid grid-cols-[4.5rem_1fr] sm:grid-cols-[6rem_1fr] print:grid-cols-[4.5rem_1fr]"
          >
            <span className={`num pt-1.5 font-semibold print:pt-0 ${repeat ? "sr-only" : ""}`}>
              {year(e.date)}
            </span>
            <span className="border-control col-start-2 border-l-2 py-1.5 pl-5 print:py-0">{e.label}</span>
          </li>
        );
      })}
    </ol>
  );
}
