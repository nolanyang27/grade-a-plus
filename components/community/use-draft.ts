"use client";
import { useState, useSyncExternalStore } from "react";
import { needsSupport } from "@/lib/community/harm";
import { COMMENT } from "@/lib/drafts";

const never = () => () => {};
// Storage can be full or turned off. A draft is a convenience, so typing goes on without it.
const attempt = <T>(action: () => T) => {
  try {
    return action();
  } catch {
    return null;
  }
};

/** Text that survives a refresh or signing in again, in this tab only. "" removes it. */
export function useDraft(name: string): [string, (text: string) => void] {
  const key = COMMENT + name;
  const saved = useSyncExternalStore(
    never,
    () => attempt(() => sessionStorage.getItem(key)) ?? "",
    () => "",
  );
  const [typed, setTyped] = useState<string | null>(null);
  const [priv, setPriv] = useState(false);
  return [
    typed ?? saved,
    (text) => {
      // Once the text says a student may be in danger, nothing in this box is kept until it's empty again.
      const secret = !!text && (priv || needsSupport(text));
      setPriv(secret);
      setTyped(text);
      attempt(() => (text && !secret ? sessionStorage.setItem(key, text) : sessionStorage.removeItem(key)));
    },
  ];
}
