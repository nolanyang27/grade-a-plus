import { getUser } from "@/lib/auth";
import { getCourse } from "@/lib/content";
import { allow } from "@/lib/rate-limit";
import { searchDocs } from "@/lib/search/docs";

const built = new Map<string, string>();

/** The search index for one course: names and links only. Built once per server, then served from memory. */
export async function GET(_request: Request, { params }: RouteContext<"/api/search/[course]">) {
  const user = await getUser();
  if (!user?.onboarded) return Response.json({ error: "signed_out" }, { status: 401 });
  if (!(await allow("any", user.id))) return Response.json({ error: "slow_down" }, { status: 429 });
  const { course: id } = await params;
  const course = await getCourse(id);
  if (!course) return Response.json({ error: "not_found" }, { status: 404 });
  let body = built.get(id);
  if (!body) built.set(id, (body = JSON.stringify(searchDocs(course))));
  return new Response(body, {
    headers: { "content-type": "application/json", "cache-control": "private, max-age=300" },
  });
}
