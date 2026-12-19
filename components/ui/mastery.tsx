import { LEVEL_LABEL, type Level } from "@/lib/learning/mastery";

/** Five states, readable without color: empty, quarter, half, full ring with a dot, filled with a check. */
export function MasteryIcon({
  level = "not_started",
  size = 18,
  label,
}: {
  level?: Level;
  size?: number;
  label?: string;
}) {
  const text = label ? `${label}: ${LEVEL_LABEL[level]}` : LEVEL_LABEL[level];
  const green = level === "proficient" || level === "mastered";
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 18 18"
      role="img"
      aria-label={text}
      className={`shrink-0 ${green ? "text-accent" : "text-muted"}`}
    >
      <title>{text}</title>
      <circle
        cx="9"
        cy="9"
        r="7.25"
        fill={level === "mastered" ? "currentColor" : "none"}
        stroke="currentColor"
        strokeWidth="1.5"
      />
      {level === "attempted" && <path d="M9 9V3.5A5.5 5.5 0 0 1 14.5 9Z" fill="currentColor" />}
      {level === "familiar" && <path d="M9 3.5a5.5 5.5 0 0 1 0 11Z" fill="currentColor" />}
      {level === "proficient" && <circle cx="9" cy="9" r="4.5" fill="currentColor" />}
      {level === "mastered" && (
        <path
          d="m5.6 9.2 2.4 2.4 4.5-5"
          fill="none"
          stroke="var(--on-accent)"
          strokeWidth="1.75"
          strokeLinecap="round"
          strokeLinejoin="round"
        />
      )}
    </svg>
  );
}
