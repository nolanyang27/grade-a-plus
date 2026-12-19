"use client";
import { useId, useRef, useState, useTransition, type ComponentProps } from "react";
import { createGroup, joinGroup } from "@/app/actions/groups";
import { attempt } from "./attempt";

function GroupForm({
  title,
  label,
  hint,
  button,
  send,
  ...input
}: {
  title: string;
  label: string;
  hint: string;
  button: string;
  send: (value: string) => Promise<{ error: string }>;
} & ComponentProps<"input">) {
  const [value, setValue] = useState("");
  const [error, setError] = useState("");
  const [pending, start] = useTransition();
  const field = useRef<HTMLInputElement>(null);
  const id = useId();
  return (
    <form
      onSubmit={(e) => {
        e.preventDefault();
        start(async () => {
          const result = await attempt(send(value));
          setError(result.error);
          field.current?.focus();
        });
      }}
    >
      <h2 className="text-17">{title}</h2>
      <label className="mt-3 block">
        <span className="mb-1.5 block font-semibold">{label}</span>
        <input
          {...input}
          ref={field}
          value={value}
          onChange={(e) => {
            setValue(e.target.value);
            setError("");
          }}
          required
          autoComplete="off"
          aria-invalid={!!error}
          aria-describedby={`${id}-hint ${id}-error`}
          className={`field ${input.className ?? ""}`}
        />
      </label>
      <p id={`${id}-hint`} className="text-13 text-muted mt-1.5">
        {hint}
      </p>
      <p id={`${id}-error`} role="alert" className="text-danger mt-1.5 empty:hidden">
        {error}
      </p>
      <button className="btn mt-4" disabled={pending}>
        {pending ? "One moment…" : button}
      </button>
    </form>
  );
}

export const JoinGroup = () => (
  <GroupForm
    title="Join a group"
    label="Invite code"
    hint="8 characters. Ask someone in the group."
    button="Join group"
    send={joinGroup}
    maxLength={12}
    autoCapitalize="characters"
    spellCheck={false}
    className="num uppercase"
  />
);

export const CreateGroup = () => (
  <GroupForm
    title="Create a group"
    label="Group name"
    hint="2 to 40 characters. Everyone in the group sees it."
    button="Create group"
    send={createGroup}
    minLength={2}
    maxLength={40}
  />
);
