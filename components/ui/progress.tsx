export function Progress({ value, label, thick }: { value: number; label: string; thick?: boolean }) {
  const percent = Math.min(100, Math.max(0, value));
  return (
    <div
      role="progressbar"
      aria-label={label}
      aria-valuenow={Math.round(percent)}
      aria-valuemin={0}
      aria-valuemax={100}
      className={`bg-border w-full overflow-hidden rounded-full ${thick ? "h-1.5" : "h-1"}`}
    >
      <div
        className="bg-accent h-full rounded-full transition-[width] duration-200"
        style={{ width: `${percent}%` }}
      />
    </div>
  );
}
