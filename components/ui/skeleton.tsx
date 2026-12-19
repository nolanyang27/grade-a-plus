/** Matches the shape of most pages: a title, a line, then rows. */
export function PageSkeleton({ rows = 5 }: { rows?: number }) {
  return (
    <div className="page" aria-busy="true" aria-label="Loading">
      <div className="skeleton h-9 w-64 max-w-full" />
      <div className="skeleton mt-3 h-4 w-96 max-w-full" />
      <div className="mt-10 space-y-3">
        {Array.from({ length: rows }, (_, i) => (
          <div key={i} className="skeleton h-16" />
        ))}
      </div>
    </div>
  );
}
