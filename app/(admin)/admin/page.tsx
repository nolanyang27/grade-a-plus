import Link from "next/link";
import { moderateComment, mute, resolveReport, unmute } from "@/app/actions/admin";
import { Act } from "@/components/admin/lazy";
import { Frame } from "@/components/admin/frame";
import { Empty } from "@/components/ui/empty";
import { commentPlace, loadQueue, placeOf } from "@/lib/admin/data";
import { muteConfirm, muteStatus } from "@/lib/admin/mute";
import { KINDS, reasonSummary, type QueueComment, type QueueItem } from "@/lib/admin/queue";
import { sealId } from "@/lib/admin/ref";
import { adminTitle } from "@/lib/admin/title";
import { requireAdmin } from "@/lib/auth";
import { ago } from "@/lib/format";

export const generateMetadata = () => adminTitle("Queue");

/** A comment its author deleted keeps its text only until an admin has handled the reports on it. */
const hasText = (c: Pick<QueueComment, "status" | "body">) => c.status !== "deleted" || c.body !== "-";

export default async function Queue() {
  await requireAdmin();
  const { items, hidden, more } = await loadQueue();
  return (
    <Frame path="/admin" title="Queue">
      {items.length === 0 ? (
        <div className="mt-6">
          <Empty>Nothing to review.</Empty>
        </div>
      ) : (
        <>
          <p className="text-muted mt-1">
            Oldest first.{more && " Showing the first 100. Handle some to see the rest."}
          </p>
          <ul className="mt-4 divide-y border-y">
            {items.map((item) => (
              <li key={item.key} id={item.key} className="scroll-mt-(--below-header) py-6">
                <Item item={item} />
              </li>
            ))}
          </ul>
        </>
      )}
      {hidden.length > 0 && (
        <section className="mt-12">
          <h2 className="text-20">Hidden comments</h2>
          <p className="text-muted mt-1">Students can&apos;t see these.</p>
          <ul className="mt-4 divide-y border-y">
            {hidden.map((c) => (
              <li key={c.id} className="py-6">
                <article aria-label={`Hidden comment by ${c.author?.nickname ?? "Deleted user"}`}>
                  <Comment comment={c} />
                  <CommentActions comment={c} reported={false} />
                </article>
              </li>
            ))}
          </ul>
        </section>
      )}
    </Frame>
  );
}

async function Item({ item: { mistake, comment, reports, at } }: { item: QueueItem }) {
  const title = mistake ? (comment ? "Possible mistake" : "Reported mistake") : "Reported comment";
  return (
    <article aria-label={title}>
      <h2 className="text-17">
        {title} <span className="text-13 text-muted font-normal">{ago(at)}</span>
      </h2>
      {mistake && <Mistake report={mistake} />}
      {comment && <Comment comment={comment} />}
      {reports.length > 0 && (
        <div className="mt-3">
          <p>Reported for: {reasonSummary(reports)}</p>
          {comment && comment.status !== "deleted" && (
            <p className="text-muted">
              {comment.status === "hidden" ? "Unhiding" : "Hiding"} or deleting the comment closes these
              reports.
            </p>
          )}
          <ul className="text-muted mt-1 list-disc pl-5">
            {reports.map(
              (r, i) =>
                r.note && (
                  <li key={i} className="break-words">
                    {r.note}
                  </li>
                ),
            )}
          </ul>
        </div>
      )}
      {mistake && (
        <div className="mt-4 flex flex-wrap gap-2">
          <Resolve report={mistake.id} as="fixed" onComment={!!comment && comment.status !== "deleted"} />
          <Resolve
            report={mistake.id}
            as="not_a_mistake"
            onComment={!!comment && comment.status !== "deleted"}
          />
        </div>
      )}
      {comment && <CommentActions comment={comment} reported={reports.length > 0} />}
    </article>
  );
}

async function Mistake({ report }: { report: NonNullable<QueueItem["mistake"]> }) {
  const place = await placeOf(report.target_id);
  return (
    <>
      <p className="mt-1 break-words">
        {place.href ? (
          <Link href={place.href} className="link inline-flex min-h-11 items-center">
            {place.label}
          </Link>
        ) : (
          place.label
        )}
      </p>
      {!(report.comment && hasText(report.comment)) && (
        <>
          <p className="text-muted">
            {KINDS[report.kind]} · {report.reporter?.nickname ?? "Deleted user"}
          </p>
          {report.message && <p className="mt-2 break-words whitespace-pre-wrap">{report.message}</p>}
        </>
      )}
    </>
  );
}

async function Comment({ comment: c }: { comment: QueueComment }) {
  const { label, href } = await commentPlace(c);
  const muted = muteStatus(c.author?.muted_until ?? null);
  return (
    <>
      {c.parent && <Parent comment={c.parent} />}
      <p className="text-muted mt-1">
        {c.author?.nickname ?? "Deleted user"}
        {muted && ` · ${muted}`}
        {c.status === "hidden" && " · Hidden from students"}
        {c.status === "deleted" && " · Deleted by author"}
      </p>
      {hasText(c) && <p className="mt-2 break-words whitespace-pre-wrap">{c.body}</p>}
      {href && (
        <Link href={href} className="link text-13 text-muted inline-flex min-h-11 items-center">
          {c.status === "visible" ? "Open the comment" : "Open the discussion"} in {label}
        </Link>
      )}
    </>
  );
}

/** The comment a reply answers. Nothing here is being reported. */
function Parent({ comment: c }: { comment: NonNullable<QueueComment["parent"]> }) {
  return (
    <div className="text-13 text-muted my-3 border-l-2 pl-3">
      <p>
        {c.status === "deleted"
          ? "In reply to a deleted comment"
          : `In reply to ${c.author?.nickname ?? "Deleted user"}${c.status === "hidden" ? ", whose comment is hidden" : ""}`}
      </p>
      {c.status !== "deleted" && (
        <blockquote className="mt-1 break-words whitespace-pre-wrap">{c.body}</blockquote>
      )}
    </div>
  );
}

function Resolve({
  report,
  as,
  onComment,
}: {
  report: number;
  as: "fixed" | "not_a_mistake";
  onComment: boolean;
}) {
  const fixed = as === "fixed";
  return (
    <Act
      label={fixed ? "Fixed" : "Not a mistake"}
      action={resolveReport.bind(null, report, as)}
      done={fixed ? "Marked as fixed." : "Marked as not a mistake."}
      confirm={{
        title: fixed ? "Mark this as fixed?" : "Mark this as not a mistake?",
        text: onComment
          ? `The comment will show "${fixed ? "Fixed" : "Not a mistake"}", and your note is posted under it as a reply from the Bellcurve team.`
          : "This closes the report. Your note is kept with it.",
        button: fixed ? "Mark as fixed" : "Mark as not a mistake",
        fields: [
          {
            name: "note",
            label: onComment ? "Your reply. Students can see it." : "Note",
            kind: "textarea",
            max: 500,
            required: true,
          },
        ],
      }}
    />
  );
}

function CommentActions({ comment: c, reported }: { comment: QueueComment; reported: boolean }) {
  const name = c.author?.nickname;
  const hidden = c.status === "hidden";
  const seen = { status: c.status, reported };
  return (
    <div className="mt-2 flex flex-wrap gap-2">
      {c.status !== "deleted" && (
        <Act
          label={hidden ? "Unhide" : "Hide"}
          action={moderateComment.bind(null, c.id, hidden ? "unhide" : "hide", seen)}
          done={`${hidden ? "Students can see it again." : "Hidden from students."}${reported ? " The reports on it are closed." : ""}`}
        />
      )}
      {reported && c.status === "visible" && (
        <Act
          label="Dismiss reports"
          action={moderateComment.bind(null, c.id, "dismiss", seen)}
          done="Reports dismissed. The comment stays up."
        />
      )}
      {c.author &&
        (muteStatus(c.author.muted_until) ? (
          <Act
            label="Unmute author"
            action={unmute.bind(null, sealId(c.author.id))}
            done={`${name} can post again.`}
          />
        ) : (
          <Act
            label="Mute author"
            action={mute.bind(null, sealId(c.author.id))}
            done={`${name} is muted.`}
            confirm={muteConfirm(c.author.nickname)}
          />
        ))}
      {c.status === "deleted" ? (
        reported && (
          <Act
            label="Mark as handled"
            action={moderateComment.bind(null, c.id, "dismiss", seen)}
            done="Handled. The text is erased."
            confirm={{
              title: "Mark this as handled?",
              text: "This closes the reports and erases the text for good. The comment stays deleted.",
              button: "Erase the text",
              danger: true,
            }}
          />
        )
      ) : (
        <Act
          label="Delete"
          action={moderateComment.bind(null, c.id, "delete", seen)}
          done="Comment deleted."
          confirm={{
            title: "Delete this comment?",
            text: "This erases the comment and any replies under it for good. It can't be undone. To take it down for now, hide it instead.",
            button: "Delete comment",
            danger: true,
            fields: [
              { name: "note", label: "Why? (optional) Only admins see this.", kind: "textarea", max: 300 },
            ],
          }}
        />
      )}
    </div>
  );
}
