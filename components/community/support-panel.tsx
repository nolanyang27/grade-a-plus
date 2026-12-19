/** Shown in place of an error when a student may be in danger. Put it inside a live region. */
export function SupportPanel({ report = false }: { report?: boolean }) {
  return (
    <div className="rounded-card text-text max-w-prose border p-4">
      <p>
        It sounds like you might be going through something hard. You don&apos;t have to handle it alone. Call
        or text 988 any time, day or night. It&apos;s free and confidential. You can also talk to an adult you
        trust, like a parent or a counselor. If you&apos;re in danger right now, call{" "}
        <a href="tel:911" className="link">
          911
        </a>
        .
      </p>
      <div className="mt-3 flex flex-wrap gap-2">
        <a href="tel:988" className="btn">
          Call 988
        </a>
        <a href="sms:988" className="btn">
          Text 988
        </a>
      </div>
      {!report && <p className="text-muted mt-3">We didn&apos;t post this, and we didn&apos;t save it.</p>}
    </div>
  );
}

/** Replaces a form whose message went to an admin, when what the student wrote about themselves needs an answer too. */
export function SentWithSupport({ onDone }: { onDone: () => void }) {
  return (
    <>
      <div role="alert">
        <p className="mb-3">Your report was sent. An admin will take a look.</p>
        <SupportPanel report />
      </div>
      <button type="button" autoFocus className="btn mt-5 w-full" onClick={onDone}>
        Done
      </button>
    </>
  );
}
