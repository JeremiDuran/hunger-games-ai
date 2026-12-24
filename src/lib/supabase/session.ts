import { createServerClient, type CookieMethodsServer } from "@supabase/ssr";
import { createClient, isAuthRetryableFetchError, type AuthError, type SupabaseClient } from "@supabase/supabase-js";
import type { Database } from "@/types/database";
import { limitCookieLifetime, SESSION_COOKIE_OPTIONS } from "./cookies";
import { getSupabasePublicEnv, getSupabaseSecretKey } from "./env";

export type SessionAuth = SupabaseClient<Database>["auth"];
type SessionCookies = Required<Pick<CookieMethodsServer, "getAll" | "setAll">>;

/**
 * Every request to Supabase Auth comes from this server, so the visitor's address is passed on: otherwise all visitors
 * would share one rate limit. Supabase accepts the address only with the secret key.
 */
export function getVisitorHeaders(requestHeaders: Headers): Record<string, string> {
  const header = process.env.CLIENT_IP_HEADER;
  if (!header) return {};
  // Proxies add addresses at the end, so whatever a visitor writes into the header comes before the real address.
  const address = requestHeaders.get(header)?.split(",").at(-1)?.trim();
  return address ? { "sb-forwarded-for": address } : {};
}

/** Supabase Auth did not answer or was too busy, so the visitor may still have a good session. */
export function isAuthUnavailable(error: AuthError | null): boolean {
  if (!error) return false;
  return isAuthRetryableFetchError(error) || error.status === 429 || (error.status ?? 0) >= 500;
}

/**
 * Reads and renews the session in the cookies. It returns `auth` alone: with the secret key, a database query made
 * without a session would bypass Row Level Security.
 */
export function createSessionAuth(cookies: SessionCookies, requestHeaders: Headers): SessionAuth {
  let isRateLimited = false;

  const { auth } = createServerClient<Database>(getSupabasePublicEnv().url, getSupabaseSecretKey(), {
    global: {
      headers: getVisitorHeaders(requestHeaders),
      fetch: async (input, init) => {
        const response = await fetch(input, init);
        isRateLimited ||= response.status === 429;
        return response;
      },
    },
    cookieOptions: SESSION_COOKIE_OPTIONS,
    cookies: {
      getAll: cookies.getAll,
      setAll(cookiesToSet, headers) {
        // When a renewal gets "too many requests", the library drops a session that is still good.
        if (isRateLimited) return;
        return cookies.setAll(
          cookiesToSet.map((cookie) => ({ ...cookie, options: limitCookieLifetime(cookie.options) })),
          headers
        );
      },
    },
  });
  return auth;
}

/** Reads and writes data as the visitor of that session: Row Level Security applies. */
export function createDataClient(auth: SessionAuth): SupabaseClient<Database> {
  const { url, publishableKey } = getSupabasePublicEnv();
  return createClient<Database>(url, publishableKey, {
    accessToken: async () => (await auth.getSession()).data.session?.access_token ?? null,
  });
}
