import { Check, X } from "lucide-react";
import Image from "next/image";
import Link from "next/link";
import { RichText } from "@/components/learn/prose";
import { ReportMistake } from "@/components/report-mistake";
import type { Feedback, PublicQuestion } from "@/lib/practice/types";
import { letter } from "./choices";

export function Stimulus({ value }: { value: NonNullable<PublicQuestion["stimulus"]> }) {
  const source = <figcaption className="text-13 text-muted mt-3">{value.source}</figcaption>;
  if (value.type === "image")
    return (
      <figure className="mb-6">
        <div className="relative h-56 sm:h-72">
          <Image
            src={value.content}
            alt={value.alt ?? ""}
            fill
            sizes="(min-width: 940px) 896px, 100vw"
            className="object-contain object-left"
          />
        </div>
        <figcaption className="text-13 text-muted mt-3">
          {[value.caption, value.credit, value.source].filter(Boolean).join(". ")}
        </figcaption>
      </figure>
    );
  if (value.type === "table") {
    const [head = [], ...rows] = value.content
      .trim()
      .split("\n")
      .map((line) => line.split("|").map((cell) => cell.trim()));
    return (
      <figure className="mb-6">
        <div className="overflow-x-auto" tabIndex={0} role="region" aria-label={value.caption ?? "Table"}>
          <table className="w-full border-collapse">
            <thead>
              <tr>
                {head.map((cell, i) => (
                  <th key={i} scope="col" className="border-b py-2 pr-5 text-left align-bottom">
                    {cell}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {rows.map((row, i) => (
                <tr key={i}>
                  {row.map((cell, j) => (
                    <td key={j} className="num border-b py-2 pr-5">
                      {cell}
                    </td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        {source}
      </figure>
    );
  }
  return (
    <figure className="mb-6 border-l-2 pl-4">
      <p className="text-17 whitespace-pre-line">{value.content}</p>
      {source}
    </figure>
  );
}

const Explain = ({ children }: { children: React.ReactNode }) => (
  <p className="text-muted mt-1">{children}</p>
);

/** The choices after grading. Marks use an icon and words as well as color. */
function GradedChoices({
  q,
  f,
  brief,
}: {
  q: PublicQuestion;
  f: Extract<Feedback, { kind: "mcq" }>;
  brief: boolean;
}) {
  return (
    <ul className="space-y-2">
      {q.choices?.map((text, i) => {
        const right = i === f.answer;
        const wrong = i === f.chosen && !right;
        return (
          <li
            key={i}
            className={`rounded-card grid grid-cols-[20px_1fr_auto] gap-x-3 border px-4 py-3 ${right ? "border-accent bg-accent-soft" : wrong ? "border-danger" : ""}`}
          >
            <span className="num text-muted">{letter(i)}</span>
            <div className="min-w-0">
              <p>
                <RichText value={text} />
              </p>
              {(!brief || right || wrong) && (
                <Explain>
                  {right ? `Why ${letter(i)}: ` : `Why not ${letter(i)}: `}
                  <RichText value={f.explanations[i] ?? ""} />
                </Explain>
              )}
            </div>
            {right && (
              <Check
                size={20}
                strokeWidth={1.5}
                className="text-accent"
                role="img"
                aria-label="Correct answer"
              />
            )}
            {wrong && (
              <X size={20} strokeWidth={1.5} className="text-danger" role="img" aria-label="Your answer" />
            )}
          </li>
        );
      })}
    </ul>
  );
}

/** A question that's been answered: what they chose, what's right, and why. `brief` explains only their choice and the
 * right one. */
export function Answered({ q, f, brief = false }: { q: PublicQuestion; f: Feedback; brief?: boolean }) {
  return (
    <>
      {f.kind === "mcq" && <GradedChoices q={q} f={f} brief={brief} />}
      {f.kind === "numeric" && (
        <dl className="space-y-2">
          <div
            className={`rounded-card flex items-center justify-between gap-3 border px-4 py-3 ${f.correct ? "border-accent bg-accent-soft" : "border-danger"}`}
          >
            <div>
              <dt className="text-13 text-muted">Your answer</dt>
              <dd className="num">{f.given}</dd>
            </div>
            {f.correct ? (
              <Check size={20} strokeWidth={1.5} className="text-accent" role="img" aria-label="Correct" />
            ) : (
              <X size={20} strokeWidth={1.5} className="text-danger" role="img" aria-label="Wrong" />
            )}
          </div>
          <div className="px-4 pt-2">
            <dt className="text-13 text-muted">Answer</dt>
            <dd>
              <span className="num">{f.value}</span>
              <Explain>
                <RichText value={f.explanation} />
              </Explain>
            </dd>
          </div>
        </dl>
      )}
      {f.kind === "frq" && (
        <div className="space-y-5">
          <WrittenAnswer text={f.text} />
          <ul className="divide-y border-y">
            {f.rubric.map((point, i) => (
              <li key={i} className="flex gap-3 py-3">
                {f.points[i] ? (
                  <Check
                    size={20}
                    strokeWidth={1.5}
                    className="text-accent shrink-0"
                    role="img"
                    aria-label="Point earned"
                  />
                ) : (
                  <X
                    size={20}
                    strokeWidth={1.5}
                    className="text-muted shrink-0"
                    role="img"
                    aria-label="Point missed"
                  />
                )}
                <span>
                  <RichText value={point} />
                </span>
              </li>
            ))}
          </ul>
          <ModelAnswer value={f.explanation} />
        </div>
      )}
      <div className="mt-4 flex flex-wrap items-center gap-x-5">
        {f.topic && (
          <Link href={f.topic.href} className="link text-13 text-muted inline-flex min-h-11 items-center">
            From topic {f.topic.label}
          </Link>
        )}
        <ReportMistake target={q.id} />
      </div>
    </>
  );
}

export const WrittenAnswer = ({ text }: { text: string }) => (
  <section>
    <h3 className="text-15">Your answer</h3>
    <p className="mt-1 wrap-break-word whitespace-pre-wrap">{text}</p>
  </section>
);
export const ModelAnswer = ({ value }: { value?: PublicQuestion["prompt"] }) =>
  value ? (
    <section>
      <h3 className="text-15">A strong answer</h3>
      <p className="text-muted mt-1">
        <RichText value={value} />
      </p>
    </section>
  ) : null;
