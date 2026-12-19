"use client";
import { useRouter } from "next/navigation";
import { useRef, useState, useTransition } from "react";
import { postComment } from "@/app/actions/community";
import { useToast } from "@/components/ui/toast";
import { beforeSending } from "@/lib/community/harm";
import { KINDS, SUPPORT, type Kind } from "@/lib/community/limits";
import { NOT_SAVED } from "@/lib/messages";
import { BodyField } from "./body-field";
import { useDraft } from "./use-draft";

export function Composer({
  unit,
  topics,
  draft,
  newest,
}: {
  unit: string;
  topics: { id: string; label: string }[];
  draft: string;
  /** Where a new post shows up first, when the list on screen is sorted or filtered some other way. */
  newest: string | null;
}) {
  const [body, setBody] = useDraft(draft);
  const [savedKind, setKind] = useDraft(`${draft}:kind`);
  const [topic, setTopic] = useDraft(`${draft}:topic`);
  const [error, setError] = useState("");
  const [pending, start] = useTransition();
  const field = useRef<HTMLTextAreaElement>(null);
  const toast = useToast();
  const router = useRouter();
  const kind = (savedKind || "general") as Kind;
  const mistake = kind === "mistake";
  return (
    <form
      className="mt-5"
      onSubmit={(e) => {
        e.preventDefault();
        if (pending) return;
        const problem = beforeSending(body);
        // The box itself says when it's too long, and stops saying it once it isn't.
        setError(problem === SUPPORT ? problem : "");
        if (problem) return;
        start(async () => {
          const result = await postComment({ unit, topic: topic || null, parent: null, kind, body }).catch(
            () => ({ error: NOT_SAVED }),
          );
          if ("error" in result) return setError(result.error);
          setBody("");
          setKind("");
          setTopic("");
          field.current?.focus({ preventScroll: true });
          toast(mistake ? "Posted, and sent to the Grade A+ team." : "Posted.");
          if (newest) router.push(newest, { scroll: false });
        });
      }}
    >
      <BodyField label="Write a post" value={body} onChange={setBody} error={error} ref={field} />
      <div className="mt-2 grid grid-cols-2 gap-3 sm:grid-cols-[12rem_1fr_auto] sm:items-end">
        <label className="block">
          <span className="text-muted mb-1 block">Type (optional)</span>
          <select value={kind} onChange={(e) => setKind(e.target.value)} className="field">
            {Object.entries(KINDS).map(([key, text]) => (
              <option key={key} value={key}>
                {text}
              </option>
            ))}
          </select>
        </label>
        <label className="block min-w-0">
          <span className="text-muted mb-1 block">Topic {mistake ? "(required)" : "(optional)"}</span>
          <select
            value={topic}
            onChange={(e) => setTopic(e.target.value)}
            required={mistake}
            className="field"
          >
            <option value="">{mistake ? "Pick a topic" : "Whole unit"}</option>
            {topics.map((t) => (
              <option key={t.id} value={t.id}>
                {t.label}
              </option>
            ))}
          </select>
        </label>
        <button disabled={!body.trim()} aria-disabled={pending} className="btn btn-primary max-sm:col-span-2">
          {pending ? "Posting" : "Post"}
        </button>
      </div>
    </form>
  );
}
