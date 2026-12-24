import "server-only";
import { createClient } from "@supabase/supabase-js";
import type { Database } from "@/types/database";
import { getSupabasePublicEnv, getSupabaseSecretKey } from "./env";

/**
 * Bypasses Row Level Security. Use only for game outcomes and narrative text,
 * and only after checking who the user is. Everything else uses the user client.
 */
export function createAdminClient() {
  const { url } = getSupabasePublicEnv();
  return createClient<Database>(url, getSupabaseSecretKey(), {
    auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false },
  });
}
