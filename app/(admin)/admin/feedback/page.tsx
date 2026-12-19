import Link from "next/link";
import { readFeedback } from "@/app/actions/admin";
import { Act } from "@/components/admin/lazy";
import { Frame } from "@/components/admin/frame";
import { Empty } from "@/components/ui/empty";
import { loadFeedback, type FeedbackRow } from "@/lib/admin/data";
import { adminTitle } from "@/lib/admin/title";
import { requireAdmin } from "@/lib/auth";
import { ago } from "@/lib/format";

export const generateMetadata = () => adminTitle("Feedback");

const Message = ({ item }: { item: FeedbackRow }) => (
  <>
    <p className="break-words whitespace-pre-wrap">{item.message}</p>
    {item.page && (
      <p className="mt-1">
        Problem on{" "}
        <Link href={item.page} prefetch={false} className="link break-all">
          {item.page}
        </Link>
      </p>
    )}
    <p className="text-13 text-muted mt-1">
      {item.author?.nickname ?? "Deleted user"} · {ago(item.created_at)}
    </p>
  </>
);

export default async function Feedback() {
  await requireAdmin();
  const [unread, read] = await Promise.all([loadFeedback("new"), loadFeedback("read")]);
  return (
    <Frame path="/admin/feedback" title="Feedback">
      {unread.length === 0 ? (
        <div className="mt-6">
          <Empty>No new feedback.</Empty>
        </div>
      ) : (
        <ul className="mt-6 divide-y border-y">
          {unread.map((f) => (
            <li key={f.id} className="py-5">
              <Message item={f} />
              <div className="mt-3">
                <Act label="Mark as read" action={readFeedback.bind(null, f.id)} done="Marked as read." />
              </div>
            </li>
          ))}
        </ul>
      )}
      {read.length > 0 && (
        <details className="mt-10">
          <summary className="flex min-h-11 items-center font-semibold">Already read</summary>
          <ul className="divide-y border-y">
            {read.map((f) => (
              <li key={f.id} className="py-5">
                <Message item={f} />
              </li>
            ))}
          </ul>
        </details>
      )}
    </Frame>
  );
}
