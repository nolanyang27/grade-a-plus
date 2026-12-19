import Link from "next/link";
import { Frame } from "@/components/admin/frame";
import { Empty } from "@/components/ui/empty";
import { loadLog } from "@/lib/admin/data";
import { actionLabel } from "@/lib/admin/log";
import { adminTitle } from "@/lib/admin/title";
import { requireAdmin } from "@/lib/auth";

export const generateMetadata = () => adminTitle("Moderation log");

const when = (iso: string) =>
  new Date(iso).toLocaleString("en-US", {
    dateStyle: "medium",
    timeStyle: "short",
    timeZone: "America/Los_Angeles",
  });

export default async function ModerationLog({ searchParams }: PageProps<"/admin/log">) {
  await requireAdmin();
  const { before } = await searchParams;
  const { entries, next } = await loadLog(/^\d{1,15}$/.test(String(before)) ? Number(before) : null);
  return (
    <Frame path="/admin/log" title="Moderation log">
      <p className="text-muted mt-1">Every admin action, newest first. This page is read-only.</p>
      {entries.length === 0 ? (
        <div className="mt-6">
          <Empty>Nothing here yet.</Empty>
        </div>
      ) : (
        <ol className="mt-4 divide-y border-y">
          {entries.map((e) => (
            <li key={e.id} className="py-4">
              <p className="break-words">
                <span className="font-semibold">{actionLabel(e.action)}</span> ·{" "}
                {e.place.href ? (
                  <Link href={e.place.href} className="link">
                    {e.place.label}
                  </Link>
                ) : (
                  e.place.label
                )}
              </p>
              {e.note && <p className="mt-1 break-words whitespace-pre-wrap">{e.note}</p>}
              <p className="text-13 text-muted mt-1">
                {e.admin?.nickname ?? (e.action === "auto_hide" ? "Automatic" : "Deleted user")} ·{" "}
                <time dateTime={e.created_at} className="num">
                  {when(e.created_at)}
                </time>
              </p>
            </li>
          ))}
        </ol>
      )}
      {next && (
        <Link href={`/admin/log?before=${next}`} className="btn mt-6">
          Older
        </Link>
      )}
    </Frame>
  );
}
