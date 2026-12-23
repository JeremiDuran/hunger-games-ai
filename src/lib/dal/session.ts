import "server-only";

import { cache } from "react";
import { isAuthSessionMissingError } from "@supabase/supabase-js";
import { getLocale } from "next-intl/server";
import { getPathname, redirect } from "@/i18n/navigation";
import { createClient } from "@/lib/supabase/server";

export interface CurrentUser {
  id: string;
  isAnonymous: boolean;
}

/** The signed-in user, checked with Supabase Auth once per request. */
export const getCurrentUser = cache(async (): Promise<CurrentUser | null> => {
  const supabase = await createClient();
  const {
    data: { user },
    error,
  } = await supabase.auth.getUser();

  if (error && !isAuthSessionMissingError(error)) {
    console.error("[session] Could not verify the user", error);
  }
  return user ? { id: user.id, isAnonymous: user.is_anonymous ?? false } : null;
});

/** For pages only: sends guests to the login page, which brings them back to `returnTo`. */
export async function requirePermanentUser(returnTo: string): Promise<CurrentUser> {
  const user = await getCurrentUser();
  if (user && !user.isAnonymous) return user;

  const locale = await getLocale();
  return redirect({
    href: { pathname: "/login", query: { next: getPathname({ href: returnTo, locale }) } },
    locale,
  });
}
