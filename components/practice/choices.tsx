import { RichText } from "@/components/learn/prose";
import { plural } from "@/lib/format";
import type { Feedback, PublicQuestion } from "@/lib/practice/types";

export const letter = (i: number) => "ABCD"[i] ?? "";

export function verdict(f: Feedback): string {
  if (f.kind === "frq")
    return `You gave yourself ${f.points.filter(Boolean).length} of ${plural(f.points.length, "point")}.`;
  if (!f.correct)
    return f.kind === "mcq"
      ? `Not quite. The answer is ${letter(f.answer)}.`
      : `Not quite. The answer is ${f.value}.`;
  const xp = f.xp > 0 ? ` +${f.xp} XP` : "";
  return `Correct.${xp}${f.capped ? " You've reached today's XP limit. Practice still counts for mastery and study time." : ""}`;
}

export function Choices({
  labelledBy,
  choices,
  choice,
  disabled,
  onChoice,
  className,
}: {
  labelledBy: string;
  choices: NonNullable<PublicQuestion["choices"]>;
  choice: number | null;
  disabled: boolean;
  onChoice: (i: number) => void;
  className: string;
}) {
  return (
    <div role="radiogroup" aria-labelledby={labelledBy} className={className}>
      {choices.map((text, i) => (
        <label
          key={i}
          className="rounded-card hover:bg-surface has-checked:border-text has-checked:bg-surface has-focus-visible:outline-accent grid min-h-12 grid-cols-[20px_1fr] items-center gap-x-3 border px-4 py-3 has-focus-visible:outline-2 has-focus-visible:outline-offset-2"
        >
          <input
            type="radio"
            name="choice"
            value={i}
            checked={choice === i}
            disabled={disabled}
            onChange={() => onChoice(i)}
            className="sr-only"
          />
          <span aria-hidden className={`num ${choice === i ? "font-semibold" : "text-muted"}`}>
            {letter(i)}
          </span>
          <span>
            <RichText value={text} />
          </span>
        </label>
      ))}
    </div>
  );
}
