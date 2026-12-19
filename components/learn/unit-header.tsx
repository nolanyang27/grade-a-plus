import Link from "next/link";
import { UnitTabs } from "@/components/learn/unit-tabs";
import { MasteryIcon } from "@/components/ui/mastery";
import { Progress } from "@/components/ui/progress";
import type { Course, Unit } from "@/lib/content/types";
import { progressOf } from "@/lib/learning/mastery";
import type { UnitState } from "@/lib/state";

export function UnitHeader({ course, unit, state }: { course: Course; unit: Unit; state: UnitState }) {
  const { proficient, total, percent } = progressOf(
    unit.topics.map((t) => t.id),
    state.mastery,
  );
  const base = `/c/${course.id}/${unit.slug}`;
  return (
    <div className="mx-auto w-full max-w-[1040px] px-5 pt-6">
      <nav aria-label="Breadcrumb" className="no-print text-muted">
        <Link href={`/c/${course.id}`} className="hover:text-text inline-flex min-h-11 items-center">
          {course.shortTitle}
        </Link>
        <span aria-hidden className="px-2">
          /
        </span>
        <span aria-current="page">Unit {unit.number}</span>
      </nav>
      {unit.status !== "verified" && (
        <p className="mb-3 border-l-2 pl-3 font-semibold">Not yet verified. Only admins can see this.</p>
      )}
      <p className="text-28 font-semibold tracking-tight">{unit.title}</p>
      {unit.subtitle && <p className="text-muted mt-1">{unit.subtitle}</p>}
      <div className="no-print mt-5 flex flex-wrap items-center gap-x-5 gap-y-3">
        <div className="w-full max-w-60">
          <Progress value={percent} label={`${unit.title} progress`} />
        </div>
        <p className="text-muted">
          <span className="num text-text">{proficient}</span> of{" "}
          <span className="num text-text">{total}</span> topics Proficient
        </p>
        <ul aria-label="Topic progress" className="flex flex-wrap gap-1.5">
          {unit.topics.map((t) => (
            <li key={t.id} className="flex">
              <MasteryIcon level={state.mastery[t.id]} label={`${t.number} ${t.title}`} />
            </li>
          ))}
        </ul>
      </div>
      <UnitTabs base={base} />
    </div>
  );
}
