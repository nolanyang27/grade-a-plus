"use client";
import { useRef, useState, useTransition } from "react";
import { requestClass } from "@/app/actions/requests";
import { BodyField } from "@/components/community/body-field";
import { SupportPanel } from "@/components/community/support-panel";
import { useToast } from "@/components/ui/toast";
import { needsSupport, size } from "@/lib/community/harm";
import { SUPPORT } from "@/lib/community/limits";
import { NOT_SAVED } from "@/lib/messages";
import { MAX_CLASS, MAX_CLASS_NOTE } from "@/lib/requests";

export function ClassRequest() {
  const [name, setName] = useState("");
  const [note, setNote] = useState("");
  const [error, setError] = useState("");
  const [pending, start] = useTransition();
  const field = useRef<HTMLInputElement>(null);
  const toast = useToast();
  return (
    <form
      className="mt-5 max-w-lg"
      // "post" keeps what they typed out of the address if they send it before the page is ready.
      method="post"
      onSubmit={(e) => {
        e.preventDefault();
        if (pending || size(note) > MAX_CLASS_NOTE) return;
        setError("");
        if (needsSupport(name) || needsSupport(note)) return setError(SUPPORT);
        start(async () => {
          const result = await requestClass({ name, note }).catch(() => ({ error: NOT_SAVED }));
          if ("error" in result) setError(result.error);
          else {
            setName("");
            setNote("");
            toast("Thanks. We got your request.");
          }
          field.current?.focus();
        });
      }}
    >
      <label className="block">
        <span className="mb-1.5 block font-semibold">Class name</span>
        <input
          ref={field}
          value={name}
          onChange={(e) => {
            setName(e.target.value);
            setError("");
          }}
          required
          minLength={2}
          maxLength={MAX_CLASS}
          autoComplete="off"
          aria-invalid={!!error && error !== SUPPORT}
          aria-describedby="class-error"
          className="field"
        />
      </label>
      <div id="class-error" role="alert" className="text-danger mt-1.5 empty:hidden">
        {error === SUPPORT ? <SupportPanel /> : error}
      </div>
      <div className="mt-4">
        <BodyField
          label="Anything we should know? (optional)"
          value={note}
          onChange={setNote}
          error=""
          max={MAX_CLASS_NOTE}
          required={false}
        />
      </div>
      <p className="text-muted mt-1">
        Your teacher&apos;s unit order helps. Only the Grade A+ team sees what you send.
      </p>
      <button disabled={!name.trim()} aria-disabled={pending} className="btn btn-primary mt-4">
        {pending ? "Sending" : "Ask for this class"}
      </button>
    </form>
  );
}
