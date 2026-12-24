import "server-only";

import { cache } from "react";
import { isAuthRetryableFetchError, isAuthSessionMissingError, type User } from "@supabase/supabase-js";
import { getLocale } from "next-intl/server";
import { getPathname, redirect } from "@/i18n/navigation";
import type { Viewer } from "@/lib/auth/viewer";
import { logError } from "@/lib/log-error";
import { createAuthClient, createClient } from "@/lib/supabase/server";

export interface CurrentUser {
  id: string;
  isAnonymous: boolean;
  /** Null for guests, who have not confirmed an address. */
  email: string | null;
  /** The address a guest asked to register, whether or not someone else already uses it. */
  pendingEmail: string | null;
}

function toCurrentUser(user: User): CurrentUser {
  const isAnonymous = user.is_anonymous ?? false;
  const requestedEmail: unknown = user.user_metadata.requested_email;
  return {
    id: user.id,
    isAnonymous,
    email: user.email || null,
    pendingEmail: isAnonymous && typeof requestedEmail === "string" ? requestedEmail : null,
  };
}

/** Checks the session with Supabase Auth, once per page. */
export const verifySession = cache(async () => {
  const auth = await createAuthClient();
  const {
    data: { user },
    error,
  } = await auth.getUser();

  if (error && !isAuthSessionMissingError(error)) logError("[session] Could not verify the user", error);

  return {
    user: user && toCurrentUser(user),
    /** Supabase Auth did not answer or was too busy, so the visitor may still have a good session. */
    isUnknown: error !== null && (error.status === 429 || isAuthRetryableFetchError(error)),
  };
});

export async function getCurrentUser(): Promise<CurrentUser | null> {
  return (await verifySession()).user;
}

/** The part of the session that the interface shows. */
export async function getViewer(): Promise<Viewer | null> {
  const user = await getCurrentUser();
  if (!user) return null;

  const supabase = await createClient();
  const { data: profile, error } = await supabase
    .from("profiles")
    .select("username, role, tokens_balance")
    .eq("id", user.id)
    .maybeSingle();
  if (error) logError("[session] Could not load the profile", error);

  return {
    isGuest: user.isAnonymous,
    username: profile?.username ?? null,
    role: profile?.role ?? "user",
    tokensBalance: profile?.tokens_balance ?? 0,
    pendingEmail: user.pendingEmail,
  };
}

async function redirectToLogin(returnTo: string) {
  const locale = await getLocale();
  return redirect({
    href: { pathname: "/login", query: { next: getPathname({ href: returnTo, locale }) } },
    locale,
  });
}

/** For pages only: sends signed-out visitors to the login page, which brings them back to `returnTo`. */
export async function requireUser(returnTo: string): Promise<CurrentUser> {
  return (await getCurrentUser()) ?? redirectToLogin(returnTo);
}

/** Like `requireUser`, for pages that guests cannot use either. */
export async function requirePermanentUser(returnTo: string): Promise<CurrentUser> {
  const user = await getCurrentUser();
  return user && !user.isAnonymous ? user : redirectToLogin(returnTo);
}
