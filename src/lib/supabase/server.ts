import "server-only";

import { createClient as createSupabaseClient } from "@supabase/supabase-js";
import { cookies, headers } from "next/headers";
import type { Database } from "@/types/database";
import { getSupabasePublicEnv, getSupabaseSecretKey } from "./env";
import { createDataClient, createSessionAuth, getVisitorHeaders } from "./session";

/** For everything about the session: who the visitor is, signing in and out, and changing credentials. */
export async function createAuthClient() {
  const cookieStore = await cookies();

  return createSessionAuth(
    {
      getAll: () => cookieStore.getAll(),
      setAll(cookiesToSet) {
        try {
          cookiesToSet.forEach(({ name, value, options }) => cookieStore.set(name, value, options));
        } catch {
          // Server Components cannot set cookies. proxy.ts refreshes the session instead.
        }
      },
    },
    await headers()
  );
}

/** Acts as the signed-in user: Row Level Security applies. */
export async function createClient() {
  return createDataClient(await createAuthClient());
}

/** Like `createAuthClient`, but it neither reads nor changes the visitor's session. */
export async function createDetachedAuthClient() {
  const { auth } = createSupabaseClient<Database>(getSupabasePublicEnv().url, getSupabaseSecretKey(), {
    global: { headers: getVisitorHeaders(await headers()) },
    auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false },
  });
  return auth;
}
