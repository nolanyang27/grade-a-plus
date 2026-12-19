"use client";
import { Check } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useOptimistic, useRef, useState, useTransition } from "react";
import { deleteComment, editComment, postComment, reportComment, voteHelpful } from "@/app/actions/community";
import { Dialog } from "@/components/ui/dialog";
import { useToast } from "@/components/ui/toast";
import type { Comment, Thread } from "@/lib/community/feed";
import { beforeSending, needsSupport, size } from "@/lib/community/harm";
import { KINDS, MAX_NOTE, REASONS, SUPPORT, type Reason } from "@/lib/community/limits";
import { NOT_SAVED } from "@/lib/messages";
import { BodyField } from "./body-field";
import { Menu } from "./menu";
import { SupportPanel } from "./support-panel";
import { useDraft } from "./use-draft";
import { useHash } from "./use-hash";

type Result = { error: string } | { ok: true };
const offline = () => ({ error: NOT_SAVED });
const REPLIES = 2;

export function ThreadItem({
  thread,
  unit,
  learn,
  canPost,
  draft,
}: {
  thread: Thread;
  unit: string;
  learn: string;
  canPost: boolean;
  draft: string;
}) {
  const hash = useHash();
  const [expanded, setExpanded] = useState(false);
  const extra = thread.replies.slice(REPLIES);
  const open = expanded || extra.some((r) => hash === `comment-${r.id}`);
  const reply =
    canPost && thread.status === "visible"
      ? async (body: string) => {
          const result = await postComment({ unit, topic: null, parent: thread.id, kind: "general", body });
          if ("ok" in result) setExpanded(true);
          return result;
        }
      : undefined;
  return (
    <li className="py-5">
      <CommentBody comment={thread} learn={learn} reply={reply} draft={draft} canPost={canPost} />
      {thread.replies.length > 0 && (
        <ul aria-label="Replies" className="mt-3 space-y-4 border-l pl-4 sm:ml-4">
          {thread.replies.map((r, i) => (
            <li key={r.id} hidden={!open && i >= REPLIES}>
              <CommentBody comment={r} learn={learn} canPost={canPost} isReply />
            </li>
          ))}
        </ul>
      )}
      {extra.length > 0 && (
        <button
          type="button"
          aria-expanded={open}
          onClick={() => setExpanded(!open)}
          className="link text-muted mt-1 inline-flex min-h-11 items-center sm:ml-4"
        >
          {open
            ? "Show fewer replies"
            : `Show ${extra.length} more ${extra.length === 1 ? "reply" : "replies"}`}
        </button>
      )}
    </li>
  );
}

function CommentBody({
  comment,
  learn,
  reply,
  draft = "",
  canPost,
  isReply = false,
}: {
  comment: Comment;
  learn: string;
  reply?: (body: string) => Promise<Result>;
  draft?: string;
  canPost: boolean;
  isReply?: boolean;
}) {
  const [mode, setMode] = useState<"read" | "edit" | "reply">("read");
  const [dialog, setDialog] = useState<"report" | "delete" | null>(null);
  const [vote, setVote] = useOptimistic({ on: comment.voted, count: comment.helpful });
  const [, start] = useTransition();
  const menu = useRef<HTMLElement>(null);
  const replyButton = useRef<HTMLButtonElement>(null);
  const toast = useToast();
  const leaving = useRef(false);
  const hadDialog = useRef(false);
  const gone = comment.status === "deleted";
  // When a comment you deleted or reported disappears, focus moves to the heading above the feed.
  useEffect(
    () => () => {
      if (leaving.current && document.activeElement === document.body)
        document.getElementById("discussion")?.focus();
    },
    [gone],
  );
  // A dialog opens from a menu that has closed by then, so the browser can't put focus back by itself.
  useEffect(() => {
    if (!dialog && hadDialog.current) menu.current?.focus();
    hadDialog.current = !!dialog;
  }, [dialog]);

  if (gone)
    return (
      <p id={`comment-${comment.id}`} className="text-muted">
        Deleted by author
      </p>
    );

  const author = comment.author ?? "Deleted user";
  const items = comment.isMine
    ? [
        ...(comment.canEdit && canPost ? [{ text: "Edit", onSelect: () => setMode("edit") }] : []),
        { text: "Delete", onSelect: () => setDialog("delete") },
      ]
    : [{ text: "Report", onSelect: () => setDialog("report") }];

  return (
    <article
      id={`comment-${comment.id}`}
      aria-label={`${isReply ? "Reply" : KINDS[comment.kind]} from ${author}`}
    >
      <div className="flex items-start justify-between gap-3">
        <p className="flex min-w-0 flex-wrap items-baseline gap-x-3 gap-y-1">
          <span className="font-semibold break-words">{author}</span>
          {comment.team && <span className="rounded-btn text-13 border px-1.5 py-0.5">Grade A+ team</span>}
          <span className="text-13 text-muted flex flex-wrap gap-x-3">
            {!isReply && <span>{KINDS[comment.kind]}</span>}
            {comment.topic && (
              <Link href={`${learn}/${comment.topic.slug}`} prefetch={false} className="link">
                {comment.topic.label}
              </Link>
            )}
            <span>{comment.when}</span>
            {comment.edited && <span>edited</span>}
          </span>
        </p>
        <Menu
          label={`More for this ${isReply ? "reply" : "comment"} from ${author}`}
          items={items}
          buttonRef={menu}
        />
      </div>

      {mode === "edit" ? (
        <EditForm
          initial={comment.body}
          save={(body) => editComment(comment.id, body)}
          onDone={(saved) => {
            setMode("read");
            if (saved) toast("Saved.");
            menu.current?.focus();
          }}
        />
      ) : (
        <p className="mt-1.5 break-words whitespace-pre-line">{comment.body}</p>
      )}

      {comment.kind === "mistake" && !isReply && (
        <p className="text-muted mt-2">
          {comment.resolution ? (
            <>
              <span className="text-text font-semibold">
                {comment.resolution === "fixed" ? "Fixed" : "Not a mistake"}
              </span>
              {comment.resolutionNote && (
                <span className="break-words whitespace-pre-line">: {comment.resolutionNote}</span>
              )}
            </>
          ) : (
            comment.reported && "Sent to the Grade A+ team for review"
          )}
        </p>
      )}

      {mode !== "edit" && (
        <div className="mt-1 -mb-2 flex items-center gap-x-5">
          {comment.isMine ? (
            <span className="text-muted inline-flex min-h-11 items-center">Helpful ({comment.helpful})</span>
          ) : (
            <button
              type="button"
              aria-pressed={vote.on}
              className="text-muted hover:text-text aria-pressed:text-text inline-flex min-h-11 items-center gap-1.5 aria-pressed:font-semibold"
              onClick={() =>
                start(async () => {
                  setVote({ on: !vote.on, count: vote.count + (vote.on ? -1 : 1) });
                  const result = await voteHelpful(comment.id, !vote.on).catch(offline);
                  if ("error" in result) toast(result.error);
                })
              }
            >
              {vote.on && <Check size={16} strokeWidth={1.5} aria-hidden />}
              Helpful ({vote.count})
            </button>
          )}
          {reply && (
            <button
              ref={replyButton}
              type="button"
              aria-expanded={mode === "reply"}
              className="text-muted hover:text-text inline-flex min-h-11 items-center"
              onClick={() => setMode(mode === "reply" ? "read" : "reply")}
            >
              Reply
            </button>
          )}
        </div>
      )}
      {mode === "reply" && reply && (
        <ReplyForm
          label={`Reply to ${author}`}
          draft={draft}
          save={reply}
          onDone={(saved) => {
            setMode("read");
            if (saved) toast("Reply posted.");
            replyButton.current?.focus();
          }}
        />
      )}

      <Dialog open={dialog === "report"} onClose={() => setDialog(null)} title="Report this comment">
        <ReportForm
          id={comment.id}
          onDone={() => {
            leaving.current = true;
            setDialog(null);
          }}
        />
      </Dialog>
      <Dialog open={dialog === "delete"} onClose={() => setDialog(null)} title="Delete this comment?">
        <DeleteForm
          id={comment.id}
          onDone={() => {
            leaving.current = true;
            setDialog(null);
          }}
        />
      </Dialog>
    </article>
  );
}

type FormProps = { save: (body: string) => Promise<Result>; onDone: (saved: boolean) => void };

function EditForm({ initial, ...form }: FormProps & { initial: string }) {
  const [body, setBody] = useState(initial);
  return <TextForm label="Edit your comment" action="Save" body={body} setBody={setBody} {...form} />;
}

function ReplyForm({ draft, ...form }: FormProps & { label: string; draft: string }) {
  const [body, setBody] = useDraft(draft);
  return <TextForm action="Post reply" body={body} setBody={setBody} {...form} />;
}

function TextForm({
  label,
  action,
  body,
  setBody,
  save,
  onDone,
}: FormProps & { label: string; action: string; body: string; setBody: (body: string) => void }) {
  const [error, setError] = useState("");
  const [pending, start] = useTransition();
  const field = useRef<HTMLTextAreaElement>(null);
  useEffect(() => field.current?.focus(), []);
  return (
    <form
      className="mt-3"
      onSubmit={(e) => {
        e.preventDefault();
        if (pending) return;
        const problem = beforeSending(body);
        // The box itself says when it's too long, and stops saying it once it isn't.
        setError(problem === SUPPORT ? problem : "");
        if (problem) return;
        start(async () => {
          const result = await save(body).catch(offline);
          if ("error" in result) return setError(result.error);
          setBody("");
          onDone(true);
        });
      }}
    >
      <BodyField label={label} value={body} onChange={setBody} error={error} ref={field} />
      <div className="mt-2 flex gap-2">
        <button disabled={!body.trim()} aria-disabled={pending} className="btn btn-primary">
          {action}
        </button>
        <button
          type="button"
          className="btn btn-quiet"
          onClick={() => {
            setBody("");
            onDone(false);
          }}
        >
          Cancel
        </button>
      </div>
    </form>
  );
}

function ReportForm({ id, onDone }: { id: number; onDone: () => void }) {
  const [note, setNote] = useState("");
  const [error, setError] = useState("");
  const [sent, setSent] = useState(false);
  const router = useRouter();
  const [pending, start] = useTransition();
  const toast = useToast();
  // The report went to an admin. What the student wrote about themselves still needs an answer.
  if (sent)
    return (
      <>
        <div role="alert">
          <p className="mb-3">Your report was sent. An admin will take a look.</p>
          <SupportPanel report />
        </div>
        <button
          type="button"
          autoFocus
          className="btn mt-5 w-full"
          onClick={() => {
            onDone();
            router.refresh();
          }}
        >
          Done
        </button>
      </>
    );
  return (
    <form
      onSubmit={(e) => {
        e.preventDefault();
        if (pending || size(note) > MAX_NOTE) return;
        const reason = new FormData(e.currentTarget).get("reason") as Reason;
        start(async () => {
          const result = await reportComment({ id, reason, note }).catch(offline);
          if ("error" in result) return setError(result.error);
          if (needsSupport(note)) return setSent(true);
          onDone();
          toast("Thanks. An admin will take a look.");
        });
      }}
    >
      <fieldset>
        <legend className="font-semibold">What&apos;s wrong with it?</legend>
        {Object.entries(REASONS).map(([key, text]) => (
          <label key={key} className="flex min-h-11 items-center gap-3">
            <input type="radio" name="reason" value={key} required className="size-5 accent-(--accent)" />
            {text}
          </label>
        ))}
      </fieldset>
      <div className="mt-3">
        <BodyField
          label="Details (optional)"
          value={note}
          onChange={setNote}
          error={error}
          max={MAX_NOTE}
          required={false}
        />
      </div>
      <p className="text-muted mt-2">The person who posted it won&apos;t know it was you.</p>
      <button aria-disabled={pending} className="btn btn-primary mt-5 w-full">
        {pending ? "Sending" : "Send report"}
      </button>
    </form>
  );
}

function DeleteForm({ id, onDone }: { id: number; onDone: () => void }) {
  const [error, setError] = useState("");
  const [pending, start] = useTransition();
  const toast = useToast();
  return (
    <>
      <p>This can&apos;t be undone. If it has replies, they stay.</p>
      {error && (
        <p role="alert" className="text-danger mt-3">
          {error}
        </p>
      )}
      <button
        type="button"
        aria-disabled={pending}
        className="btn btn-danger mt-5 w-full"
        onClick={() => {
          if (pending) return;
          start(async () => {
            const result = await deleteComment(id).catch(offline);
            if ("error" in result) return setError(result.error);
            onDone();
            toast("Deleted.");
          });
        }}
      >
        {pending ? "Deleting" : "Delete"}
      </button>
    </>
  );
}
