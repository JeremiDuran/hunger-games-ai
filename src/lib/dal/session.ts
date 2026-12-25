import "server-only";

import { cache } from "react";
import { isAuthSessionMissingError } from "@supabase/supabase-js";
import { getLocale } from "next-intl/server";
import { getPathname, redirect } from "@/i18n/navigation";
import type { Viewer } from "@/lib/auth/viewer";
import { logError } from "@/lib/log-error";
import { createAuthClient, createClient } from "@/lib/supabase/server";
import { isAuthUnavailable } from "@/lib/supabase/session";
import { loadCredits } from "./credits";

export interface CurrentUser {
  id: string;
  /** Null when Supabase Auth has no address for this user. */
  email: string | null;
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
    user: user && ({ id: user.id, email: user.email || null } satisfies CurrentUser),
    /** The visitor may still have a good session, so do not treat them as signed out. */
    isUnknown: isAuthUnavailable(error),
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
  const [{ data: profile, error }, credits] = await Promise.all([
    supabase.from("profiles").select("username, role").eq("id", user.id).maybeSingle(),
    loadCredits(supabase).catch((error: unknown) => {
      logError("[session] Could not load the credits", error);
      return null;
    }),
  ]);
  if (error) logError("[session] Could not load the profile", error);

  return {
    username: profile?.username ?? null,
    role: profile?.role ?? "user",
    credits,
  };
}

async function redirectToLogin(returnTo: string) {
  const locale = await getLocale();
  return redirect({
    href: { pathname: "/login", query: { next: getPathname({ href: returnTo, locale }) } },
    locale,
  });
}

/**
 * For pages only: sends signed-out visitors to the login page, which brings them back to `returnTo`. Call it in every
 * page that is not public: a layout does not run again when the visitor moves between its pages.
 */
export async function requireUser(returnTo: string): Promise<CurrentUser> {
  const { user, isUnknown } = await verifySession();
  if (user) return user;
  // Shows the error page. The login page would tell someone with a good session that they are signed out.
  if (isUnknown) throw new Error("Supabase Auth could not say who the visitor is");
  return redirectToLogin(returnTo);
}
