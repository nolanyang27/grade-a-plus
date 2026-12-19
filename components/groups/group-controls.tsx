"use client";
import { useEffect, useRef, useState, useTransition } from "react";
import { deleteGroup, leaveGroup, removeMember } from "@/app/actions/groups";
import { Dialog } from "@/components/ui/dialog";
import { useToast } from "@/components/ui/toast";
import type { Member } from "@/lib/groups";
import { attempt } from "./attempt";

export function InviteCode({ code }: { code: string }) {
  const toast = useToast();
  return (
    <div className="mt-3 flex items-center justify-between gap-3">
      <span className="num text-20 select-all">{code}</span>
      <button
        type="button"
        className="btn"
        aria-label="Copy invite code"
        onClick={() =>
          navigator.clipboard.writeText(code).then(
            () => toast("Invite code copied."),
            () => toast("That didn't copy. Select the code and copy it yourself."),
          )
        }
      >
        Copy
      </button>
    </div>
  );
}

export function Members({
  group,
  members,
  canRemove,
}: {
  group: string;
  members: Member[];
  canRemove: boolean;
}) {
  const toast = useToast();
  const [pending, start] = useTransition();
  const [removing, setRemoving] = useState<Member | null>(null);
  const heading = useRef<HTMLHeadingElement>(null);
  const count = useRef(members.length);
  // The button that was pressed goes away with its row, so move focus to the list.
  useEffect(() => {
    if (members.length < count.current) heading.current?.focus();
    count.current = members.length;
  }, [members.length]);

  const remove = (member: Member) => {
    setRemoving(null);
    start(async () => {
      const result = await attempt(removeMember(group, member.key));
      toast(
        "error" in result ? result.error : `${member.nickname} was removed. The invite code changed too.`,
      );
    });
  };
  return (
    <section>
      <h2 ref={heading} tabIndex={-1} className="text-17">
        Members <span className="num text-muted font-normal">{members.length}</span>
      </h2>
      <ul className="mt-2 divide-y border-y">
        {members.map((m) => (
          <li key={m.key} className="flex min-h-12 items-center justify-between gap-3 py-0.5">
            <span className="min-w-0 wrap-anywhere">
              {m.nickname}
              {(m.isMe || m.isOwner) && (
                <span className="text-muted">
                  {" "}
                  ({[m.isMe && "you", m.isOwner && "owner"].filter(Boolean).join(", ")})
                </span>
              )}
            </span>
            {canRemove && !m.isMe && (
              <button
                type="button"
                className="btn btn-quiet -mr-3"
                aria-label={`Remove ${m.nickname}`}
                disabled={pending}
                onClick={() => setRemoving(m)}
              >
                Remove
              </button>
            )}
          </li>
        ))}
      </ul>
      <Dialog
        open={!!removing}
        onClose={() => setRemoving(null)}
        title={`Remove ${removing?.nickname ?? "member"}?`}
      >
        <p>
          They won&apos;t see this group or its leaderboard anymore. The invite code changes, so share the new
          one with anyone who still needs to join.
        </p>
        <button className="btn btn-danger mt-5 w-full" onClick={() => removing && remove(removing)}>
          Remove from group
        </button>
      </Dialog>
    </section>
  );
}

export function LeaveOrDelete({
  group,
  isOwner,
  alone,
}: {
  group: string;
  isOwner: boolean;
  alone: boolean;
}) {
  const [open, setOpen] = useState<"leave" | "delete" | null>(null);
  const [error, setError] = useState("");
  const [pending, start] = useTransition();
  const ask = (what: "leave" | "delete") => {
    setError("");
    setOpen(what);
  };
  return (
    <div className="flex flex-wrap gap-3">
      {!(isOwner && alone) && (
        <button type="button" className="btn" onClick={() => ask("leave")}>
          Leave group
        </button>
      )}
      {isOwner && (
        <button type="button" className="btn btn-danger" onClick={() => ask("delete")}>
          Delete group
        </button>
      )}
      <Dialog
        open={!!open}
        onClose={() => setOpen(null)}
        title={open === "delete" ? "Delete this group?" : "Leave this group?"}
      >
        <p>
          {open === "delete"
            ? "The group and its leaderboard go away for everyone in it. No one loses XP or study time. It can't be undone."
            : isOwner
              ? "You're the owner, so whoever has been here the longest after you takes over. You'll need a code to come back."
              : "You won't see its leaderboard anymore. You'll need a code to come back."}
        </p>
        {error && (
          <p role="alert" className="text-danger mt-3">
            {error}
          </p>
        )}
        <button
          className="btn btn-danger mt-5 w-full"
          disabled={pending}
          onClick={() =>
            start(async () => {
              const result = await attempt(open === "delete" ? deleteGroup(group) : leaveGroup(group));
              setError(result.error);
            })
          }
        >
          {open === "delete" ? "Delete group" : "Leave group"}
        </button>
      </Dialog>
    </div>
  );
}
