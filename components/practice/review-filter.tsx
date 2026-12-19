"use client";
import { useRouter } from "next/navigation";
import { useTransition } from "react";

export function ReviewFilter({
  value,
  groups,
}: {
  value: string;
  groups: { id: string; title: string; units: { id: string; title: string }[] }[];
}) {
  const router = useRouter();
  const [pending, start] = useTransition();
  return (
    <label className="block w-full max-w-xs" aria-busy={pending}>
      <span className="sr-only">Show mistakes from</span>
      <select
        // Starts over when the address changes, so the back button shows the right choice.
        key={value}
        defaultValue={value}
        className="field"
        onChange={(e) => {
          const [kind, id] = e.target.value.split(":");
          start(() => router.push(id ? `/review?${kind}=${id}` : "/review", { scroll: false }));
        }}
      >
        <option value="">All courses</option>
        {groups.map((c) => (
          <optgroup key={c.id} label={c.title}>
            <option value={`course:${c.id}`}>All of {c.title}</option>
            {c.units.map((u) => (
              <option key={u.id} value={`unit:${u.id}`}>
                {u.title}
              </option>
            ))}
          </optgroup>
        ))}
      </select>
    </label>
  );
}
