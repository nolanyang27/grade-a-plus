import { unstable_rethrow } from "next/navigation";
import { NOT_SAVED, SIGNED_OUT } from "@/lib/messages";

/**
 * What to tell a student when a Server Action throws. A signed-out request is redirected before it reaches the
 * action, so ask whether that's why. An action that ends in redirect() also throws, and that isn't a failure.
 */
export function whyFailed(error: unknown): Promise<{ error: string }> {
  unstable_rethrow(error);
  return fetch("/api/heartbeat", { method: "POST", body: "{}" }).then(
    (r) => ({ error: r.status === 401 ? SIGNED_OUT : NOT_SAVED }),
    () => ({ error: NOT_SAVED }),
  );
}
