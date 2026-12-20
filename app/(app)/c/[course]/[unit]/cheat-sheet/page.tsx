import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { Fragment } from "react";
import { RichText } from "@/components/learn/prose";
import { PrintButton } from "@/components/learn/print-button";
import { requireUser } from "@/lib/auth";
import { getUnit } from "@/lib/content";
import type { Rich } from "@/lib/content/types";

type Props = PageProps<"/c/[course]/[unit]/cheat-sheet">;

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { course, unit } = await params;
  const found = await getUnit(course, unit);
  return {
    title: found ? `Cheat sheet · Unit ${found.unit.number} · ${found.course.shortTitle}` : "Cheat sheet",
  };
}

/** Math, `**bold**`, and `*italics*`, and nothing else. */
const Text = ({ value }: { value: Rich }) =>
  typeof value === "string"
    ? marked(value)
    : value.map((part, i) => (
        <Fragment key={i}>{typeof part === "string" ? marked(part) : <RichText value={[part]} />}</Fragment>
      ));
function marked(value: string) {
  return value.split(/(\*{3}[^*]+\*{3}|\*\*[^*]+\*\*|\*[^*]+\*)/).map((part, i) => {
    const text = part.replace(/^\*+|\*+$/g, "");
    if (part.startsWith("***"))
      return (
        <strong key={i}>
          <em>{text}</em>
        </strong>
      );
    if (part.startsWith("**")) return <strong key={i}>{text}</strong>;
    return part.startsWith("*") ? <em key={i}>{text}</em> : part;
  });
}

export default async function CheatSheet({ params }: Props) {
  const [user, { course: courseId, unit: slug }] = await Promise.all([requireUser(), params]);
  const found = await getUnit(courseId, slug, user.isAdmin);
  const sheet = found?.unit.cheatSheet;
  if (!found || !sheet) notFound();
  const { course, unit } = found;
  return (
    <div className="page">
      <div className="no-print mb-8 flex flex-wrap items-center justify-between gap-4">
        <p className="text-muted">Prints on one page.</p>
        <PrintButton />
      </div>
      <article className="sheet">
        <div className="sheet-top">
          <h1>{unit.title}</h1>
          <p>
            {course.shortTitle}, Unit {unit.number}
          </p>
        </div>
        <p className="sheet-thesis">
          <RichText value={sheet.thesis} />
        </p>
        <table>
          <caption className="sr-only">{sheet.rows}</caption>
          <thead>
            <tr>
              <th scope="col">{sheet.rows}</th>
              {sheet.columns.map((c) => (
                <th key={c} scope="col">
                  {c}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {sheet.changes.map(([what, before, after], i) => (
              <tr key={i}>
                <th scope="row">
                  <RichText value={what} />
                </th>
                <td>
                  <RichText value={before} />
                </td>
                <td>
                  <RichText value={after} />
                </td>
              </tr>
            ))}
          </tbody>
        </table>
        <div className="sheet-columns">
          {sheet.sections.map((s) => (
            <section key={s.title}>
              <h2>{s.title}</h2>
              <ul>
                {s.points.map((p, i) => (
                  <li key={i}>
                    <Text value={p} />
                  </li>
                ))}
              </ul>
            </section>
          ))}
        </div>
      </article>
    </div>
  );
}
