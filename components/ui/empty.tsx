import type { ReactNode } from "react";

export function Empty({ children, action }: { children: ReactNode; action?: ReactNode }) {
  return (
    <div className="rounded-card text-muted border border-dashed px-6 py-10 text-center">
      <p>{children}</p>
      {action && <div className="mt-4">{action}</div>}
    </div>
  );
}
