import "server-only";

import { createHmac } from "node:crypto";
import { getSupabaseSecretKey } from "@/lib/supabase/env";

export type SecurityEvent =
  | "account_deleted"
  | "ai_limit_reached"
  | "confirmation_not_sent"
  | "cross_site_request_blocked"
  | "data_exported"
  | "game_limit_reached"
  | "guest_started"
  | "password_changed"
  | "password_check_failed"
  | "password_reset_not_sent"
  | "registration_requested"
  | "sign_in_failed"
  | "signed_in"
  | "unauthenticated_request";

/**
 * Writes one JSON line, so a log service can filter and alert on `event`.
 * Pass IDs, counts and route names only: no names, emails, tokens or text written by players.
 */
export function logSecurityEvent(event: SecurityEvent, details: Record<string, string | number | boolean> = {}) {
  console.warn(JSON.stringify({ type: "security", event, at: new Date().toISOString(), ...details }));
}

/** The same address always gives the same code, so attempts on one account can be counted without logging the address. */
export function toAccountCode(email: string): string {
  return createHmac("sha256", getSupabaseSecretKey()).update(email.toLowerCase()).digest("hex").slice(0, 16);
}
