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
  return (
    <label className="mt-2 flex items-center gap-3">
      <span className="text-muted">Topic</span>
      <select
        value={value}
        className="field max-w-80 min-w-0"
        onChange={(e) => router.push(options.find((o) => o.slug === e.target.value)!.href, { scroll: false })}
      >
        {options.map((o) => (
          <option key={o.slug} value={o.slug}>
            {o.label}
          </option>
        ))}
      </select>
    </label>
  );
}
