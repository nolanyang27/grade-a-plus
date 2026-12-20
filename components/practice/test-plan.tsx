import { Check } from "lucide-react";
import Link from "next/link";
import { weekdayDate } from "@/lib/format";
import type { TestPlan } from "@/lib/learning/today";

export function TestPlanList({ course, plan }: { course: string; plan: TestPlan }) {
  const practice = (unit: string) => `/c/${course}/${unit}/practice`;
  return (
    <ol aria-labelledby="plan" className="mt-4 divide-y border-y">
      {plan.days.map(({ day, test, topics, done }, i) => {
        const links = test
          ? [{ key: "test", href: `${practice(plan.unit.slug)}?start=test`, label: "Unit test", done }]
          : topics.map((t) => ({
              key: t.topic.id,
              href: `${practice(t.unit.slug)}?topic=${t.topic.slug}`,
              label: t.topic.title,
              done: t.done,
            }));
        return (
          <li
            key={day}
            aria-current={i === 0 ? "date" : undefined}
            className={`px-3 py-1 sm:flex sm:gap-6 ${i === 0 ? "bg-surface font-semibold" : ""}`}
          >
            <p className={`flex w-28 shrink-0 items-center pt-2 sm:pt-0 ${i === 0 ? "" : "text-muted"}`}>
              {i === 0 ? "Today" : weekdayDate(day)}
            </p>
            <ul className="flex min-w-0 flex-1 flex-wrap gap-x-6">
              {links.map((l) => (
                <li key={l.key}>
                  <Link
                    href={l.href}
                    className={`hover:text-accent inline-flex min-h-11 items-center gap-2 ${l.done ? "text-muted" : ""}`}
                  >
                    {l.done && (
                      <Check
                        size={18}
                        strokeWidth={1.5}
                        role="img"
                        aria-label="Done"
                        className="text-accent shrink-0"
                      />
                    )}
                    {l.label}
                  </Link>
                </li>
              ))}
            </ul>
          </li>
        );
      })}
    </ol>
  );
}
