import type { CookieOptions } from "@supabase/ssr";

/** A session that is not used for this long is forgotten by the browser. Every refresh starts the period again. */
export const SESSION_COOKIE_DAYS = 30;
const SESSION_COOKIE_MAX_AGE_SECONDS = SESSION_COOKIE_DAYS * 24 * 60 * 60;

const isProduction = process.env.NODE_ENV === "production";

/** Only the server reads the session, so page scripts cannot see the tokens. Plain HTTP is allowed for local development. */
export const SESSION_COOKIE_OPTIONS = {
  // Browsers accept this prefix only from this exact host over HTTPS, so no other subdomain can plant a session.
  ...(isProduction && { name: "__Host-session" }),
  httpOnly: true,
  secure: isProduction,
  sameSite: "lax",
  path: "/",
} as const satisfies CookieOptions & { name?: string };

/** `@supabase/ssr` always asks for 400 days and ignores a `maxAge` in its options, so it is shortened when saving. */
export function limitCookieLifetime(options: CookieOptions): CookieOptions {
  return { ...options, maxAge: Math.min(options.maxAge ?? Infinity, SESSION_COOKIE_MAX_AGE_SECONDS) };
}

/** Matches the session cookie and its numbered parts, for a sign-out that Supabase Auth could not confirm. */
export function isSessionCookie(name: string): boolean {
  return /^(__Host-session|sb-.+-auth-token)(\.\d+)?$/.test(name);
}
