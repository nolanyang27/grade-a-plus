import { redirect } from "next/navigation";

export default async function UnitPage({ params }: PageProps<"/c/[course]/[unit]">) {
  const { course, unit } = await params;
  redirect(`/c/${encodeURIComponent(course)}/${encodeURIComponent(unit)}/learn`);
}
