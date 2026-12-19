import { unstable_rethrow } from "next/navigation";
import { NOT_SAVED } from "@/lib/messages";

/** A failed request becomes a message. A redirect keeps going. */
export const attempt = <T>(work: Promise<T>): Promise<T | { error: string }> =>
  work.catch((e) => {
    unstable_rethrow(e);
    return { error: NOT_SAVED };
  });
