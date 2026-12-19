import Link from "next/link";
import { Frame } from "@/components/admin/frame";
import { RichText } from "@/components/learn/prose";
import { Empty } from "@/components/ui/empty";
import { statusCounts, statusName, toRead } from "@/lib/admin/status";
import { adminTitle } from "@/lib/admin/title";
import { requireAdmin } from "@/lib/auth";
import { getCourses } from "@/lib/content";

export const generateMetadata = () => adminTitle("Content status");

const TH = "border-b py-2 pr-5 text-left font-normal";
const TD = "border-b py-3 pr-5 align-top";

export default async function ContentStatus() {
  await requireAdmin();
  const courses = await getCourses(true);
  return (
    <Frame path="/admin/content" title="Content status">
      <p className="text-muted mt-1">
        What&apos;s in this build. The live site never includes drafts. A copy running on your own computer
        can.
      </p>
      {courses.length === 0 && (
        <div className="mt-6">
          <Empty>No courses in this build yet.</Empty>
        </div>
      )}
      {courses.map((course) => {
        const review = course.units
          .map((unit) => ({ unit, items: toRead(course, unit) }))
          .filter(({ items }) => items.length);
        return (
          <section key={course.id} aria-labelledby={course.id} className="mt-10">
            <h2 id={course.id} className="text-20">
              {course.title}
            </h2>
            <p className="text-muted">{statusName(course.status)}</p>
            <div
              className="mt-3 overflow-x-auto"
              tabIndex={0}
              role="region"
              aria-label={`${course.title} units`}
            >
              <table className="w-full min-w-[34rem] border-collapse">
                <thead className="text-muted">
                  <tr>
                    <th scope="col" className={TH}>
                      Unit
                    </th>
                    <th scope="col" className={TH}>
                      Status
                    </th>
                    <th scope="col" className={TH}>
                      Topics
                    </th>
                    <th scope="col" className={TH}>
                      Questions
                    </th>
                  </tr>
                </thead>
                <tbody>
                  {course.units.map((u) => (
                    <tr key={u.id}>
                      <th scope="row" className={`${TD} text-left font-semibold`}>
                        {u.number}. {u.title}
                      </th>
                      <td className={TD}>{statusName(u.status)}</td>
                      <td className={TD}>{statusCounts(u.topics)}</td>
                      <td className={TD}>{statusCounts(u.questions)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            {review.map(({ unit, items }) => (
              <details key={unit.id} className="border-b">
                <summary className="flex min-h-11 items-center font-semibold">
                  To read in Unit {unit.number} ({items.length})
                </summary>
                <ul className="pb-3">
                  {items.map((i) => (
                    <li key={i.id}>
                      <Link href={i.href} className="link inline-flex min-h-11 items-center break-words">
                        <span>
                          <RichText value={i.label} />
                        </span>
                      </Link>
                    </li>
                  ))}
                </ul>
              </details>
            ))}
          </section>
        );
      })}
    </Frame>
  );
}
