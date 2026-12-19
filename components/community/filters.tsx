"use client";
import Link from "next/link";
import { useRouter } from "next/navigation";

export function FilterLinks({
  label,
  options,
}: {
  label: string;
  options: { text: string; href: string; current: boolean }[];
}) {
  return (
    <nav aria-label={label} className="flex flex-wrap gap-x-5">
      {options.map((o) => (
        <Link
          key={o.text}
          href={o.href}
          scroll={false}
          prefetch={false}
          aria-current={o.current ? "true" : undefined}
          className="text-muted hover:text-text aria-[current]:text-text inline-flex min-h-11 items-center decoration-2 underline-offset-8 aria-[current]:font-semibold aria-[current]:underline"
        >
          {o.text}
        </Link>
      ))}
    </nav>
  );
}

export function TopicFilter({
  value,
  options,
}: {
  value: string;
  options: { slug: string; label: string; href: string }[];
}) {
  const router = useRouter();
  // A button instead of going on each change: arrow keys change a closed menu one step at a time.
  return (
    <form
      className="mt-2 flex items-center gap-3"
      onSubmit={(e) => {
        e.preventDefault();
        const slug = new FormData(e.currentTarget).get("topic");
        router.push(options.find((o) => o.slug === slug)!.href, { scroll: false });
      }}
    >
      <label className="flex min-w-0 flex-1 items-center gap-3 sm:max-w-96">
        <span className="text-muted">Topic</span>
        <select
          key={value}
          name="topic"
          aria-label="Filter by topic"
          defaultValue={value}
          className="field min-w-0"
        >
          {options.map((o) => (
            <option key={o.slug} value={o.slug}>
              {o.label}
            </option>
          ))}
        </select>
      </label>
      <button className="btn">Apply</button>
    </form>
  );
}
