"use client";
import { createContext, use, useEffect, useRef, useState, useTransition } from "react";
import {
  findStudents,
  mute,
  rename,
  resetXp,
  setTemporaryPassword,
  unmute,
  type StudentRow,
} from "@/app/actions/admin";
import { Dialog } from "@/components/ui/dialog";
import { useToast } from "@/components/ui/toast";
import { muteConfirm, muteStatus } from "@/lib/admin/mute";
import { ago, duration, plural } from "@/lib/format";
import { NOT_SAVED } from "@/lib/messages";

type Field = { name: string; label: string; required?: boolean } & (
  | { kind: "input" | "textarea"; max: number; hint?: string }
  | { kind: "select"; options: { value: string; label: string; help: string }[] }
);
export type Confirm = {
  title: string;
  text: string;
  button: string;
  danger?: boolean | "confirm";
  fields?: Field[];
};

/** Runs again after a change inside search results, which don't refresh on their own. */
const Refresh = createContext<() => Promise<void>>(async () => {});

/** One button for one admin action. With `confirm`, a dialog says what will happen first. */
export function Act({
  label,
  action,
  done,
  confirm,
  className = "",
}: {
  label: string;
  action: (form: FormData) => Promise<{ error: string } | { ok: true }>;
  done: string;
  confirm?: Confirm;
  className?: string;
}) {
  const [open, setOpen] = useState(false);
  const [error, setError] = useState("");
  const [pending, start] = useTransition();
  // Typed text lives here, not in the dialog, so Escape or a stray tap outside doesn't lose it.
  const [draft, setDraft] = useState<Record<string, string>>({});
  const button = useRef<HTMLButtonElement>(null);
  /** Set while an action is finishing: the row the button was in. */
  const row = useRef<HTMLElement | null>(null);
  const toast = useToast();
  const refresh = use(Refresh);
  // If the action removed this button, focus the row's next button, or the page title when the row went too.
  useEffect(
    () => () => {
      if (!row.current) return;
      const next = row.current.isConnected ? row.current.querySelector("button") : null;
      (next ?? document.querySelector<HTMLElement>("#admin-title"))?.focus();
    },
    [],
  );
  // The button outlived its action, so anything that removes it later is something else's doing.
  useEffect(() => {
    if (!pending) row.current = null;
  }, [pending]);
  const run = (form: FormData) =>
    start(async () => {
      const result = await action(form).catch(() => ({ error: NOT_SAVED }));
      if ("error" in result) {
        setError(result.error);
        if (!confirm) toast(result.error);
        return;
      }
      row.current = button.current?.closest("li") ?? null;
      setOpen(false);
      setDraft({});
      toast(done);
      await refresh();
    });
  return (
    <>
      <button
        ref={button}
        type="button"
        // aria-disabled throughout this file, because `disabled` drops keyboard focus while an action runs.
        aria-disabled={pending}
        className={`btn ${confirm?.danger === true ? "btn-danger" : ""} ${className}`}
        onClick={() => {
          if (pending) return;
          setError("");
          if (confirm) setOpen(true);
          else run(new FormData());
        }}
      >
        {label}
      </button>
      {confirm && (
        <Dialog open={open} onClose={() => setOpen(false)} title={confirm.title}>
          <form
            onSubmit={(e) => {
              e.preventDefault();
              if (!pending) run(new FormData(e.currentTarget));
            }}
          >
            <p>{confirm.text}</p>
            {confirm.fields?.map((f) => (
              <FieldRow
                key={f.name}
                field={f}
                value={draft[f.name]}
                onChange={(value) => setDraft((d) => ({ ...d, [f.name]: value }))}
              />
            ))}
            {error && (
              <p role="alert" className="text-danger mt-3">
                {error}
              </p>
            )}
            <button
              aria-disabled={pending}
              className={`btn mt-5 w-full ${confirm.danger ? "btn-danger" : "btn-primary"}`}
            >
              {pending ? "Saving" : confirm.button}
            </button>
          </form>
        </Dialog>
      )}
    </>
  );
}

function FieldRow({
  field,
  value = field.kind === "select" ? field.options[0]!.value : "",
  onChange,
}: {
  field: Field;
  value?: string;
  onChange: (value: string) => void;
}) {
  const shared = {
    name: field.name,
    required: field.required,
    className: "field",
    value,
    onChange: (e: { target: { value: string } }) => onChange(e.target.value),
  };
  return (
    <label className="mt-4 block">
      <span className="mb-1.5 block font-semibold">{field.label}</span>
      {field.kind === "select" ? (
        <>
          <select {...shared}>
            {field.options.map((o) => (
              <option key={o.value} value={o.value}>
                {o.label}
              </option>
            ))}
          </select>
          <span aria-live="polite" className="text-muted mt-2 block">
            {field.options.find((o) => o.value === value)?.help}
          </span>
        </>
      ) : field.kind === "input" ? (
        <input {...shared} maxLength={field.max} autoComplete="off" />
      ) : (
        <textarea {...shared} maxLength={field.max} rows={3} />
      )}
      {field.kind !== "select" && field.hint && <span className="text-muted mt-2 block">{field.hint}</span>}
    </label>
  );
}

export function StudentSearch() {
  const [found, setFound] = useState<{ query: string; students: StudentRow[] } | null>(null);
  const [error, setError] = useState("");
  const [pending, start] = useTransition();
  const search = async (query: string) => {
    const result = await findStudents(query).catch(() => ({ error: NOT_SAVED }));
    if ("error" in result) return setError(result.error);
    setError("");
    setFound({ query, students: result.students });
  };
  return (
    <Refresh
      value={async () => {
        if (found) await search(found.query);
      }}
    >
      <form
        role="search"
        className="mt-6 flex max-w-md items-end gap-2"
        onSubmit={(e) => {
          e.preventDefault();
          if (pending) return;
          const query = String(new FormData(e.currentTarget).get("nickname"));
          start(() => search(query));
        }}
      >
        <label className="flex-1">
          <span className="mb-1.5 block font-semibold">Nickname or school email</span>
          <input
            name="nickname"
            type="search"
            required
            maxLength={100}
            autoComplete="off"
            className="field"
          />
        </label>
        <button className="btn" aria-disabled={pending}>
          Find student
        </button>
      </form>
      <p role="status" className="text-muted mt-4">
        {error ||
          (pending
            ? "Searching"
            : found &&
              (found.students.length === 50
                ? "Showing the first 50. Type more of the nickname to narrow it down."
                : found.students.length
                  ? plural(found.students.length, "student")
                  : found.query.includes("@")
                    ? `No account uses "${found.query}".`
                    : `No nickname contains "${found.query}".`))}
      </p>
      {found && found.students.length > 0 && (
        <ul className="mt-4 divide-y border-y">
          {found.students.map((s) => (
            <li key={s.joined} className="py-5">
              <Student student={s} />
            </li>
          ))}
        </ul>
      )}
    </Refresh>
  );
}

function Student({ student: s }: { student: StudentRow }) {
  const muted = muteStatus(s.mutedUntil);
  return (
    <article aria-label={s.nickname}>
      <h2 className="text-17 break-words">
        {s.nickname}
        {s.isAdmin && <span className="text-13 text-muted ml-2 font-normal">Admin</span>}
      </h2>
      <p className="text-muted mt-1">
        <span className="num text-text">{s.xp.toLocaleString("en-US")}</span> XP ·{" "}
        <span className="num text-text">{duration(s.seconds)}</span> studied · Joined {ago(s.joined)}
      </p>
      <p className="text-muted">
        {s.courses.length ? s.courses.join(", ") : "No courses"}
        {!s.visible && " · Hidden from leaderboards"}
      </p>
      {muted && <p className="mt-1 font-semibold">{muted}</p>}
      <div className="mt-3 flex flex-wrap gap-2">
        <Act
          label="Change nickname"
          action={rename.bind(null, s.ref)}
          done="Nickname changed."
          confirm={{
            title: "Change this nickname?",
            text: `Everyone sees the new nickname right away. ${s.nickname} can still change it again in Settings.`,
            button: "Change nickname",
            fields: [
              {
                name: "nickname",
                label: "New nickname",
                kind: "input",
                max: 24,
                required: true,
                hint: "2 to 24 characters. Letters, numbers, spaces, periods, dashes, and underscores.",
              },
            ],
          }}
        />
        {muted ? (
          <Act label="Unmute" action={unmute.bind(null, s.ref)} done={`${s.nickname} can post again.`} />
        ) : (
          <Act
            label="Mute"
            action={mute.bind(null, s.ref)}
            done={`${s.nickname} is muted.`}
            confirm={muteConfirm(s.nickname)}
          />
        )}
        <Act
          label="Reset XP"
          action={resetXp.bind(null, s.ref)}
          done="XP reset to 0."
          confirm={{
            title: `Reset ${s.nickname}'s XP?`,
            text: `This erases all ${s.xp.toLocaleString("en-US")} XP they've earned, so they start again from 0 on every leaderboard. Their mastery and study time stay. It can't be undone.`,
            button: "Reset XP",
            danger: true,
            fields: [
              {
                name: "note",
                label: "Why? Only admins see this.",
                kind: "textarea",
                max: 300,
                required: true,
              },
            ],
          }}
        />
        {!s.isAdmin && <TemporaryPassword student={s} />}
      </div>
    </article>
  );
}

function TemporaryPassword({ student: s }: { student: StudentRow }) {
  const [open, setOpen] = useState(false);
  const [error, setError] = useState("");
  const [password, setPassword] = useState("");
  const [pending, start] = useTransition();
  const shown = useRef<HTMLParagraphElement>(null);
  useEffect(() => {
    if (password) shown.current?.focus();
  }, [password]);
  // Closing forgets the password, so this is the only time anyone can read it.
  const close = () => {
    setOpen(false);
    setPassword("");
    setError("");
  };
  const set = () =>
    start(async () => {
      const result = await setTemporaryPassword(s.ref).catch(() => ({ error: NOT_SAVED }));
      if ("error" in result) setError(result.error);
      else setPassword(result.password);
    });
  return (
    <>
      <button type="button" className="btn" onClick={() => setOpen(true)}>
        Set a temporary password
      </button>
      <Dialog
        open={open}
        onClose={close}
        title={password ? "Temporary password" : `Set a temporary password for ${s.nickname}?`}
      >
        {password ? (
          <>
            <p ref={shown} tabIndex={-1} className="num text-20 outline-none select-all">
              {password}
            </p>
            <p className="mt-4">
              Give this to {s.nickname} in person. You won&apos;t see it again after you close this. They have
              to pick their own password when they sign in with it.
            </p>
            <button type="button" className="btn btn-primary mt-5 w-full" onClick={close}>
              Done
            </button>
          </>
        ) : (
          <>
            <p>
              Their old password stops working and they&apos;re signed out everywhere. The site can&apos;t
              tell who owns an email, so check in person that this account&apos;s school email is theirs.
              Search by that email to be sure this is the right account.
            </p>
            <p role="alert" className="text-danger mt-3 empty:hidden">
              {error}
            </p>
            <button
              type="button"
              aria-disabled={pending}
              className="btn btn-danger mt-5 w-full"
              onClick={() => !pending && set()}
            >
              {pending ? "Saving" : "Set a temporary password"}
            </button>
          </>
        )}
      </Dialog>
    </>
  );
}
