import { notFound } from "next/navigation";
import { UnitHeader } from "@/components/learn/unit-header";
import { StudyTimer } from "@/components/learn/study-timer";
import { requireUser } from "@/lib/auth";
import { getUnit } from "@/lib/content";
import { unitState } from "@/lib/state";

export default async function UnitLayout({ params, children }: LayoutProps<"/c/[course]/[unit]">) {
  const [user, { course, unit }] = await Promise.all([requireUser(), params]);
  const found = await getUnit(course, unit, user.isAdmin);
  if (!found) notFound();
  return (
    <>
      <UnitHeader {...found} state={await unitState(found.unit.id)} />
      <StudyTimer unit={found.unit.id} />
      {children}
    </>
  );
}
