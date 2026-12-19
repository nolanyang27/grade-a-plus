"use client";
import { useState, useTransition } from "react";
import { postComment } from "@/app/actions/community";
import { useToast } from "@/components/ui/toast";
import { KINDS, type Kind } from "@/lib/community/limits";
import { NOT_SAVED } from "@/lib/messages";
import { BodyField } from "./body-field";

export function Composer({ unit, topics }: { unit: string; topics: { id: string; label: string }[] }) {
  const [body, setBody] = useState("");
  const [kind, setKind] = useState<Kind>("question");
  const [topic, setTopic] = useState("");
  const [error, setError] = useState("");
  const [pending, start] = useTransition();
  const toast = useToast();
  const mistake = kind === "mistake";
  return (
    <form
      className="mt-5"
      onSubmit={(e) => {
        e.preventDefault();
        start(async () => {
          const result = await postComment({ unit, topic: topic || null, parent: null, kind, body }).catch(
            () => ({ error: NOT_SAVED }),
          );
          if ("error" in result) return setError(result.error);
          setError("");
          setBody("");
          setKind("question");
          setTopic("");
          toast(mistake ? "Posted, and sent to the Grade A+ team." : "Posted.");
        });
      }}
    >
      <BodyField label="Write a comment" value={body} onChange={setBody} error={error} />
      <div className="mt-2 grid gap-3 sm:grid-cols-[12rem_1fr_auto] sm:items-end">
        <label className="block">
          <span className="text-muted mb-1 block">Type</span>
          <select value={kind} onChange={(e) => setKind(e.target.value as Kind)} className="field">
            {Object.entries(KINDS).map(([key, text]) => (
              <option key={key} value={key}>
                {text}
              </option>
            ))}
          </select>
        </label>
        <label className="block min-w-0">
          <span className="text-muted mb-1 block">Topic{mistake ? "" : " (optional)"}</span>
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
        <button disabled={pending || !body.trim()} className="btn btn-primary">
          {pending ? "Posting" : "Post"}
        </button>
      </div>
    </form>
  );
}
