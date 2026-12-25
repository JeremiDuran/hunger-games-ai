"use server";

import { setTimeout as sleep } from "node:timers/promises";
import type { AuthError } from "@supabase/supabase-js";
import { cookies } from "next/headers";
import { cameFromEmailLink, checkPassword } from "@/lib/auth/credentials";
import { getCurrentUser } from "@/lib/dal/session";
import {
  changePasswordSchema,
  deleteAccountSchema,
  passwordResetSchema,
  registerSchema,
  signInSchema,
  type ChangePasswordInput,
  type DeleteAccountInput,
  type PasswordResetInput,
  type RegisterInput,
  type SignInInput,
} from "@/lib/schemas/auth";
import { logSecurityEvent, toAccountCode } from "@/lib/security-log";
import { getSiteUrl } from "@/lib/site-url";
import { createAdminClient } from "@/lib/supabase/admin";
import { isSessionCookie } from "@/lib/supabase/cookies";
import { createAuthClient } from "@/lib/supabase/server";

/** The codes are translated by the forms. None of them says whether an address has an account. */
export type AuthErrorCode =
  | "invalid"
  | "unauthorized"
  | "invalidCredentials"
  | "emailNotConfirmed"
  | "wrongPassword"
  | "samePassword"
  | "weakPassword"
  | "rateLimited"
  | "failed";

export type AuthResult = { ok: true } | { ok: false; error: AuthErrorCode };

const SUPABASE_ERRORS: Partial<Record<string, AuthErrorCode>> = {
  invalid_credentials: "invalidCredentials",
  email_not_confirmed: "emailNotConfirmed",
  same_password: "samePassword",
  weak_password: "weakPassword",
  email_address_invalid: "invalid",
  over_request_rate_limit: "rateLimited",
  over_email_send_rate_limit: "rateLimited",
};

/** Supabase gives these answers only for addresses with an account, or only for addresses without one. */
const REVEALING_CODES = new Set(["email_exists", "user_already_exists", "over_email_send_rate_limit"]);

/**
 * The time Supabase takes also differs between addresses with and without an account, so an answer never comes sooner.
 * Sending an email takes longer than checking a password.
 */
const MIN_SIGN_IN_MS = 500;
const MIN_EMAIL_MS = 1500;

function fail(error: AuthErrorCode): AuthResult {
  return { ok: false, error };
}

function failWith(action: string, error: AuthError): AuthResult {
  const code = SUPABASE_ERRORS[error.code ?? ""] ?? "failed";
  if (code === "failed") console.error(`[auth] ${action} failed`, { code: error.code, status: error.status });
  return fail(code);
}

/** The links in emails come back here, and then continue to `next`. */
function emailRedirectTo(next: string): string {
  const url = getSiteUrl("/api/auth/callback");
  url.searchParams.set("next", next);
  return url.href;
}

/** Forgets the session in this browser, for when Supabase Auth cannot be asked to end it. */
async function deleteSessionCookies() {
  const cookieStore = await cookies();
  for (const { name } of cookieStore.getAll()) {
    if (isSessionCookie(name)) cookieStore.delete(name);
  }
}

export async function signIn(input: SignInInput): Promise<AuthResult> {
  const parsed = signInSchema.safeParse(input);
  if (!parsed.success) return fail("invalid");

  const minimumTime = sleep(MIN_SIGN_IN_MS);
  const auth = await createAuthClient();
  const { data, error } = await auth.signInWithPassword(parsed.data);
  if (!error) {
    logSecurityEvent("signed_in", { userId: data.user.id });
    return { ok: true };
  }

  logSecurityEvent("sign_in_failed", { account: toAccountCode(parsed.data.email), reason: error.code ?? "unknown" });
  await minimumTime;
  return failWith("Sign-in", error);
}

/**
 * Sends a confirmation email: the account works after its link is opened. The answer is the same when the address
 * already has an account, so the form does not reveal who has one.
 */
export async function register(input: RegisterInput): Promise<AuthResult> {
  const parsed = registerSchema.safeParse(input);
  if (!parsed.success) return fail("invalid");
  const { email, password, username } = parsed.data;

  logSecurityEvent("registration_requested", { account: toAccountCode(email) });
  const minimumTime = sleep(MIN_EMAIL_MS);
  const auth = await createAuthClient();
  const { error } = await auth.signUp({
    email,
    password,
    options: { data: { username }, emailRedirectTo: emailRedirectTo("/lobby") },
  });
  await minimumTime;

  if (!error) return { ok: true };
  if (!REVEALING_CODES.has(error.code ?? "")) return failWith("Registration", error);
  // Only the log shows that no email was sent.
  logSecurityEvent("confirmation_not_sent", { reason: error.code ?? "unknown" });
  return { ok: true };
}

/** Always succeeds for a valid address: the visitor must not learn whether it has an account, or was asked before. */
export async function requestPasswordReset(input: PasswordResetInput): Promise<AuthResult> {
  const parsed = passwordResetSchema.safeParse(input);
  if (!parsed.success) return fail("invalid");

  const minimumTime = sleep(MIN_EMAIL_MS);
  const auth = await createAuthClient();
  const { error } = await auth.resetPasswordForEmail(parsed.data.email, { redirectTo: emailRedirectTo("/profile") });
  if (error) logSecurityEvent("password_reset_not_sent", { reason: error.code ?? "unknown" });
  await minimumTime;
  return { ok: true };
}

export async function changePassword(input: ChangePasswordInput): Promise<AuthResult> {
  const parsed = changePasswordSchema.safeParse(input);
  if (!parsed.success) return fail("invalid");
  const { currentPassword, password } = parsed.data;

  const user = await getCurrentUser();
  if (!user?.email) return fail("unauthorized");

  // Supabase Auth asks for the current password too, except in a session from a recovery email, however old it is.
  if (currentPassword === undefined) {
    if (!(await cameFromEmailLink())) return fail("wrongPassword");
  } else {
    const check = await checkPassword({ id: user.id, email: user.email }, currentPassword);
    if (!check.ok) return check;
  }

  const auth = await createAuthClient();
  const { error } = await auth.updateUser({ password, current_password: currentPassword });
  if (error) return failWith("Password change", error);
  logSecurityEvent("password_changed", { userId: user.id });

  // Whoever else was signed in may be the reason for the change.
  const { error: signOutError } = await auth.signOut({ scope: "others" });
  if (signOutError) console.error("[auth] Could not end the other sessions", { code: signOutError.code });
  return { ok: true };
}

/** Ends the session on this device only. */
export async function signOut(): Promise<AuthResult> {
  const auth = await createAuthClient();
  const { error } = await auth.signOut({ scope: "local" });
  if (error) {
    console.error("[auth] Could not end the session, so its cookies are deleted", { code: error.code });
    await deleteSessionCookies();
  }
  return { ok: true };
}

/** Deletes the user and, through foreign keys, the profile, games and presets. It cannot be undone. */
export async function deleteAccount(input: DeleteAccountInput): Promise<AuthResult> {
  const parsed = deleteAccountSchema.safeParse(input);
  if (!parsed.success) return fail("invalid");

  const user = await getCurrentUser();
  if (!user?.email) return fail("unauthorized");

  const check = await checkPassword({ id: user.id, email: user.email }, parsed.data.password);
  if (!check.ok) return check;

  const { error } = await createAdminClient().auth.admin.deleteUser(user.id);
  if (error) return failWith("Account deletion", error);
  logSecurityEvent("account_deleted", { userId: user.id });

  await deleteSessionCookies();
  return { ok: true };
}
