import { isAuthApiError, isAuthSessionMissingError, type AuthError } from "@supabase/supabase-js";

const REFUSED = [400, 403, 404, 422];

/**
 * True when Supabase was busy, slow, or down, so nobody knows yet whether the session is good. Never treat that as
 * signed out: only a clear "no" ends a session. 401 isn't one, because it means our own key was refused.
 */
export const isTemporary = (error: AuthError | null | undefined) =>
  !!error &&
  !isAuthSessionMissingError(error) &&
  error.name !== "AuthInvalidJwtError" &&
  !(isAuthApiError(error) && REFUSED.includes(error.status));
