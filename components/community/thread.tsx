"use client";
import { Check } from "lucide-react";
import Link from "next/link";
import { useEffect, useOptimistic, useRef, useState, useTransition } from "react";
import { deleteComment, editComment, postComment, reportComment, voteHelpful } from "@/app/actions/community";
import { Dialog } from "@/components/ui/dialog";
import { useToast } from "@/components/ui/toast";
import type { Comment, Thread } from "@/lib/community/feed";
import { KINDS, REASONS, type Reason } from "@/lib/community/limits";
import { NOT_SAVED } from "@/lib/messages";
import { BodyField } from "./body-field";
import { Menu } from "./menu";
import { useHash } from "./use-hash";

type Result = { error: string } | { ok: true };
const offline = () => ({ error: NOT_SAVED });
const REPLIES = 2;

export function ThreadItem({
  thread,
  unit,
  learn,
  canPost,
}: {
  thread: Thread;
  unit: string;
  learn: string;
  canPost: boolean;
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
      <CommentBody comment={thread} learn={learn} reply={reply} canPost={canPost} />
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
  canPost,
  isReply = false,
}: {
  comment: Comment;
  learn: string;
  reply?: (body: string) => Promise<Result>;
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
  const deleting = useRef(false);
  const gone = comment.status === "deleted";
  // When your comment disappears, focus moves to the heading above the feed instead of getting lost.
  useEffect(
    () => () => {
      if (deleting.current) document.getElementById("discussion")?.focus();
      deleting.current = false;
    },
    [gone],
  );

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
        <TextForm
          label="Edit your comment"
          initial={comment.body}
          action="Save"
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
        <TextForm
          label={`Reply to ${author}`}
          initial=""
          action="Post reply"
          save={reply}
          onDone={(saved) => {
            setMode("read");
            if (saved) toast("Reply posted.");
            replyButton.current?.focus();
          }}
        />
      )}

      <Dialog open={dialog === "report"} onClose={() => setDialog(null)} title="Report this comment">
        <ReportForm id={comment.id} onDone={() => setDialog(null)} />
      </Dialog>
      <Dialog open={dialog === "delete"} onClose={() => setDialog(null)} title="Delete this comment?">
        <DeleteForm
          id={comment.id}
          onDone={() => {
            deleting.current = true;
            setDialog(null);
          }}
        />
      </Dialog>
    </article>
  );
}

function TextForm({
  label,
  initial,
  action,
  save,
  onDone,
}: {
  label: string;
  initial: string;
  action: string;
  save: (body: string) => Promise<Result>;
  onDone: (saved: boolean) => void;
}) {
  const [body, setBody] = useState(initial);
  const [error, setError] = useState("");
  const [pending, start] = useTransition();
  const field = useRef<HTMLTextAreaElement>(null);
  useEffect(() => field.current?.focus(), []);
  return (
    <form
      className="mt-3"
      onSubmit={(e) => {
        e.preventDefault();
        start(async () => {
          const result = await save(body).catch(offline);
          if ("error" in result) return setError(result.error);
          onDone(true);
        });
      }}
    >
      <BodyField label={label} value={body} onChange={setBody} error={error} ref={field} />
      <div className="mt-2 flex gap-2">
        <button disabled={pending || !body.trim()} className="btn btn-primary">
          {action}
        </button>
        <button type="button" className="btn btn-quiet" onClick={() => onDone(false)}>
          Cancel
        </button>
      </div>
    </form>
  );
}

function ReportForm({ id, onDone }: { id: number; onDone: () => void }) {
  const [error, setError] = useState("");
  const [pending, start] = useTransition();
  const toast = useToast();
  return (
    <form
      onSubmit={(e) => {
        e.preventDefault();
        const form = new FormData(e.currentTarget);
        start(async () => {
          const reason = form.get("reason") as Reason;
          const result = await reportComment({ id, reason, note: String(form.get("note")) }).catch(offline);
          if ("error" in result) return setError(result.error);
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
      <label className="mt-3 block">
        <span className="mb-1.5 block font-semibold">Details (optional)</span>
        <textarea name="note" rows={3} maxLength={300} className="field" />
      </label>
      <p className="text-muted mt-2">The person who posted it won&apos;t know it was you.</p>
      {error && (
        <p role="alert" className="text-danger mt-3">
          {error}
        </p>
      )}
      <button disabled={pending} className="btn btn-primary mt-5 w-full">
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
        disabled={pending}
        className="btn btn-danger mt-5 w-full"
        onClick={() =>
          start(async () => {
            const result = await deleteComment(id).catch(offline);
            if ("error" in result) return setError(result.error);
            onDone();
            toast("Deleted.");
          })
        }
      >
        {pending ? "Deleting" : "Delete"}
      </button>
    </>
  );
}
