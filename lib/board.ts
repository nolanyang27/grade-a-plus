export type Board = { period: "week" | "all"; course?: string; group?: string };

export function boardUrl({ period, course, group }: Board): string {
  const params = new URLSearchParams();
  if (course) params.set("course", course);
  else if (group) params.set("group", group);
  if (period === "all") params.set("period", "all");
  return params.size ? `/leaderboard?${params}` : "/leaderboard";
}

/** `missing` means the address asked for a course or group this student can't see. */
export function readBoard(
  params: Record<string, string | string[] | undefined>,
  courses: string[],
  groups: string[],
): { board: Board; missing: boolean } {
  const period = params.period === "all" ? "all" : "week";
  const { course, group } = params;
  if (typeof course === "string" && courses.includes(course))
    return { board: { period, course }, missing: false };
  if (typeof group === "string" && groups.includes(group))
    return { board: { period, group }, missing: false };
  return { board: { period }, missing: !!(course || group) };
}
