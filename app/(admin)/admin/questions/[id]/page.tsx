import Image from "next/image";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Frame } from "@/components/admin/frame";
import { RichText } from "@/components/learn/prose";
import { loadReportsOn, placeOf } from "@/lib/admin/data";
import { KINDS } from "@/lib/admin/queue";
import { statusName } from "@/lib/admin/status";
import { adminTitle } from "@/lib/admin/title";
import { requireAdmin } from "@/lib/auth";
import { findQuestion, findSchoolQuestion } from "@/lib/content";
import { ago } from "@/lib/format";
import type { Question } from "@/lib/content/types";

export const generateMetadata = () => adminTitle("Question");

/** One question with its answer key, so an admin can check a report. Nothing here can be changed. */
export default async function QuestionPage({ params }: PageProps<"/admin/questions/[id]">) {
  await requireAdmin();
  const id = (await params).id;
  const found = await findQuestion(id, true);
  const school = found ? null : await findSchoolQuestion(id, true);
  const q = found?.question ?? school;
  if (!q) notFound();
  const [place, reports] = await Promise.all([
    found ? placeOf(found.topic.id) : { label: "School question", href: null },
    loadReportsOn(q.id),
  ]);
  return (
    <Frame path="/admin/content" title={`Question ${q.id.split(".").at(-1)}`}>
      <p className="text-muted mt-1">
        {place.href && (
          <Link href={place.href} className="link inline-flex min-h-11 items-center">
            {place.label}
          </Link>
        )}{" "}
        · {statusName(q.status)}
      </p>
      {reports.length > 0 && (
        <section className="mt-4 border-y py-4">
          <h2 className="text-17">Open reports</h2>
          <ul className="divide-y">
            {reports.map((r) => (
              <li key={r.id} className="py-3">
                <p className="text-muted">
                  {KINDS[r.kind]} · {r.reporter?.nickname ?? "Deleted user"} · {ago(r.created_at)}
                </p>
                {r.message && <p className="mt-1 break-words whitespace-pre-wrap">{r.message}</p>}
                <Link
                  href={`/admin#report-${r.id}`}
                  className="link text-13 text-muted inline-flex min-h-11 items-center"
                >
                  Back to it in the queue
                </Link>
              </li>
            ))}
          </ul>
        </section>
      )}
      {q.stimulus && <Stimulus stimulus={q.stimulus} />}
      <p className="text-17 mt-6 font-semibold break-words">
        <RichText value={q.prompt} />
      </p>
      {q.choices && (
        <ol className="mt-4 divide-y border-y">
          {q.choices.map((c) => (
            <li key={c.id} className="py-4">
              <p className={c.id === q.answer ? "font-semibold" : ""}>
                {c.id}. <RichText value={c.text} />
                {c.id === q.answer && <span className="text-accent"> Correct answer</span>}
              </p>
              <p className="text-muted mt-1">
                <RichText value={c.explanation} />
              </p>
            </li>
          ))}
        </ol>
      )}
      {q.numeric && (
        <p className="mt-4">
          Answer:{" "}
          <span className="num font-semibold">
            {q.numeric.value} {q.numeric.unit}
          </span>
          {q.numeric.tolerance > 0 && `, give or take ${q.numeric.tolerance}`}
        </p>
      )}
      {q.explanation && (
        <section className="mt-6">
          <h2 className="text-17">{q.kind === "frq" ? "Model answer" : "Worked solution"}</h2>
          <p className="mt-2 break-words whitespace-pre-wrap">
            <RichText value={q.explanation} />
          </p>
        </section>
      )}
      {q.rubric && (
        <section className="mt-6">
          <h2 className="text-17">Rubric</h2>
          <ul className="mt-2 list-disc space-y-1 pl-5">
            {q.rubric.map((r, i) => (
              <li key={i}>
                <RichText value={r.point} />
              </li>
            ))}
          </ul>
        </section>
      )}
      <section className="mt-6">
        <h2 className="text-17">Sources</h2>
        <ul className="mt-2 list-disc space-y-1 pl-5">
          {[...q.sources, ...(q.stimulus ? [q.stimulus.source] : [])].map((s, i) => (
            <li key={i} className="break-words">
              {s.url ? (
                <a href={s.url} target="_blank" rel="noopener noreferrer" className="link">
                  {s.label}
                </a>
              ) : (
                s.label
              )}
              {s.locator && `, ${s.locator}`}
            </li>
          ))}
        </ul>
      </section>
    </Frame>
  );
}

function Stimulus({ stimulus: s }: { stimulus: NonNullable<Question["stimulus"]> }) {
  return (
    <figure className="mt-6 border-l-2 pl-4">
      {s.type === "image" ? (
        <Image
          src={s.content}
          alt={s.alt ?? ""}
          width={640}
          height={400}
          className="h-auto w-full max-w-md"
        />
      ) : s.type === "table" ? (
        <div className="overflow-x-auto" tabIndex={0} role="region" aria-label="Table">
          <table className="border-collapse">
            <tbody>
              {s.content.split("\n").map((row, i) => (
                <tr key={i}>
                  {row.split("|").map((cell, j) => (
                    <td key={j} className="border-b py-2 pr-5 whitespace-nowrap">
                      {cell.trim()}
                    </td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ) : (
        <p className="break-words whitespace-pre-wrap">{s.content}</p>
      )}
      {(s.caption || s.credit) && (
        <figcaption className="text-13 text-muted mt-2">
          {[s.caption, s.credit, s.license].filter(Boolean).join(". ")}
        </figcaption>
      )}
    </figure>
  );
}
