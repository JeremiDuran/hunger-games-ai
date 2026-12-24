import "server-only";

import { logSecurityEvent } from "@/lib/security-log";
import { createAuthClient, createDetachedAuthClient } from "@/lib/supabase/server";

type PasswordCheck = { ok: true } | { ok: false; error: "wrongPassword" | "rateLimited" | "failed" };

/** Tries the password in a separate session that is closed again, so the visitor's own session does not change. */
export async function checkPassword(user: { id: string; email: string }, password: string): Promise<PasswordCheck> {
  const auth = await createDetachedAuthClient();
  const { error } = await auth.signInWithPassword({ email: user.email, password });
  if (!error) {
    await auth.signOut({ scope: "local" });
    return { ok: true };
  }

  logSecurityEvent("password_check_failed", { userId: user.id, reason: error.code ?? "unknown" });
  if (error.code === "invalid_credentials") return { ok: false, error: "wrongPassword" };
  if (error.code === "over_request_rate_limit") return { ok: false, error: "rateLimited" };
  return { ok: false, error: "failed" };
}

/** How long after opening a link from a recovery email it counts as proof of owning the account. */
const EMAIL_LINK_MAX_AGE_SECONDS = 15 * 60;
const EMAIL_LINK_METHODS = new Set(["recovery", "otp"]);

/** True when the visitor opened this session with a link sent to their address, a short time ago. */
export async function cameFromEmailLink(): Promise<boolean> {
  const auth = await createAuthClient();
  const { data } = await auth.getClaims();
  const now = Date.now() / 1000;

  return (data?.claims.amr ?? []).some(
    (entry) =>
      typeof entry !== "string" &&
      EMAIL_LINK_METHODS.has(entry.method) &&
      now - entry.timestamp < EMAIL_LINK_MAX_AGE_SECONDS
  );
}
