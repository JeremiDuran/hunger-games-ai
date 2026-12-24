/** Public Supabase settings. Next.js inlines NEXT_PUBLIC_ variables, so each one must be read by its full name. */
export function getSupabasePublicEnv() {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const publishableKey = process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY;

  if (!url || !publishableKey) {
    throw new Error(
      "Missing NEXT_PUBLIC_SUPABASE_URL or NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY environment variables"
    );
  }

  return { url, publishableKey };
}

/** Bypasses Row Level Security. It exists only on the server: Next.js never sends it to the browser. */
export function getSupabaseSecretKey() {
  const secretKey = process.env.SUPABASE_SECRET_KEY;
  if (!secretKey) {
    throw new Error("Missing SUPABASE_SECRET_KEY environment variable");
  }
  return secretKey;
}
