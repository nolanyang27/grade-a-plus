import { setClassRequest } from "@/app/actions/admin";
import { Frame } from "@/components/admin/frame";
import { Act } from "@/components/admin/lazy";
import { Empty } from "@/components/ui/empty";
import { loadClassRequests, type ClassRequestRow } from "@/lib/admin/data";
import { adminTitle } from "@/lib/admin/title";
import { requireAdmin } from "@/lib/auth";
import { ago, plural } from "@/lib/format";
import type { ClassStatus } from "@/lib/requests";

export const generateMetadata = () => adminTitle("Requests");

const CHOICES: { status: ClassStatus; label: string; done: string }[] = [
  { status: "planned", label: "Planned", done: "Marked as planned." },
  { status: "added", label: "Added", done: "Marked as added." },
  { status: "declined", label: "Decline", done: "Declined." },
  { status: "open", label: "Undo", done: "Moved back to the list." },
];
const SHOWN: Record<ClassStatus, string> = {
  open: "",
  planned: "Planned",
  added: "Added",
  declined: "Declined",
};

const Request = ({ request: r }: { request: ClassRequestRow }) => (
  <article aria-label={r.name}>
    <div className="flex flex-wrap items-baseline justify-between gap-x-4">
      <h2 className="text-17 min-w-0 break-words">{r.name}</h2>
      <p>
        <span className="num">{r.votes}</span> {r.votes === 1 ? "student" : "students"}
      </p>
    </div>
    <p className="text-13 text-muted mt-1">
      {SHOWN[r.status] && <span className="text-text font-semibold">{SHOWN[r.status]} · </span>}
      First asked by {r.firstBy} · {ago(r.since)}
    </p>
    {r.notes.length > 0 && (
      <ul aria-label="Notes" className="mt-3 space-y-3 border-l pl-4">
        {r.notes.map((n, i) => (
          <li key={i}>
            <p className="break-words whitespace-pre-wrap">{n.text}</p>
            <p className="text-13 text-muted">{n.by}</p>
          </li>
        ))}
      </ul>
    )}
    <div className="mt-3 flex flex-wrap gap-2">
      {CHOICES.filter((c) => c.status !== r.status).map((c) => (
        <Act
          key={c.status}
          label={c.label}
          action={setClassRequest.bind(null, r.id, c.status)}
          done={c.done}
        />
      ))}
    </div>
  </article>
);

export default async function Requests() {
  const me = await requireAdmin();
  const all = await loadClassRequests(me.id);
  const waiting = all.filter((r) => r.status === "open" || r.status === "planned");
  const decided = all.filter((r) => !waiting.includes(r));
  return (
    <Frame path="/admin/requests" title="Requests">
      <p className="text-muted mt-1">
        Classes students asked for, the most wanted first. Each student sees what you decide about theirs.
      </p>
      {waiting.length === 0 ? (
        <div className="mt-6">
          <Empty>No class requests waiting.</Empty>
        </div>
      ) : (
        <ul className="mt-6 divide-y border-y">
          {waiting.map((r) => (
            <li key={r.id} className="py-5">
              <Request request={r} />
            </li>
          ))}
        </ul>
      )}
      {decided.length > 0 && (
        <details className="mt-10">
          <summary className="flex min-h-11 items-center font-semibold">Added or declined</summary>
          <ul className="divide-y border-y">
            {decided.map((r) => (
              <li key={r.id} className="py-5">
                <Request request={r} />
              </li>
            ))}
          </ul>
        </details>
      )}
      {all.length === 100 && (
        <p className="text-muted mt-6">Only the first {plural(100, "class", "classes")} are shown.</p>
      )}
    </Frame>
  );
}
