/** Matches the shape of most pages: a title, a line, then rows. */
export function PageSkeleton({ rows = 5 }: { rows?: number }) {
  return (
    <div className="page" role="status" aria-label="Loading">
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

export function TilesSkeleton() {
  return (
    <div className="page" role="status" aria-label="Loading">
      <div className="skeleton h-9 w-40" />
      <div className="mt-13 grid grid-cols-2 gap-x-4 gap-y-8 sm:gap-x-6 md:grid-cols-3 lg:grid-cols-4">
        {Array.from({ length: 6 }, (_, i) => (
          <div key={i}>
            <div className="skeleton aspect-square" />
            <div className="skeleton mt-3 h-5 w-3/4" />
          </div>
        ))}
      </div>
    </div>
  );
}
