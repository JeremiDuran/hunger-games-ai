import "server-only";

import { NextResponse, type NextRequest } from "next/server";
import { verifySession } from "@/lib/dal/session";
import { logSecurityEvent } from "@/lib/security-log";
import { createClient } from "@/lib/supabase/server";

/** The codes are the API contract: the browser turns them into translated text, and they never carry internal details. */
const ERROR_STATUS = {
  invalid_request: 400,
  unauthorized: 401,
  insufficient_credits: 402,
  forbidden: 403,
  /** The player has not asked for an earlier event of the phase yet. */
  events_left: 403,
  not_found: 404,
  conflict: 409,
  game_finished: 409,
  busy: 409,
  too_large: 413,
  limit_reached: 429,
  unexpected: 500,
  storage_full: 507,
} as const;

export type ApiErrorCode = keyof typeof ERROR_STATUS;

export function apiError(code: ApiErrorCode) {
  return NextResponse.json({ error: code }, { status: ERROR_STATUS[code] });
}

/** Browsers add this header themselves and pages cannot change it. Other clients do not send it. */
function isFromAnotherSite(req: NextRequest) {
  const site = req.headers.get("sec-fetch-site");
  return site !== null && site !== "same-origin" && site !== "none";
}

/** First step of every route handler: refuses other sites and signed-out callers before any other work. */
export async function authorizeRequest(req: NextRequest) {
  const route = req.nextUrl.pathname;

  if (isFromAnotherSite(req)) {
    logSecurityEvent("cross_site_request_blocked", { route });
    return { ok: false, response: apiError("forbidden") } as const;
  }

  const { user, isUnknown } = await verifySession();
  // "Unauthorized" would send someone to the login page whose session is probably still good.
  if (isUnknown) return { ok: false, response: apiError("unexpected") } as const;
  if (!user) {
    logSecurityEvent("unauthenticated_request", { route });
    return { ok: false, response: apiError("unauthorized") } as const;
  }
  return { ok: true, supabase: await createClient(), user } as const;
}

type JsonBody = { ok: true; value: unknown } | { ok: false; response: NextResponse };

/** Reads a JSON body and stops as soon as it is larger than `maxBytes`, whatever its Content-Length says. */
export async function readJsonBody(req: NextRequest, maxBytes: number): Promise<JsonBody> {
  const chunks: Uint8Array[] = [];
  let size = 0;

  if (req.body) {
    // Leaving the loop early cancels the rest of the upload.
    for await (const chunk of req.body) {
      size += chunk.byteLength;
      if (size > maxBytes) return { ok: false, response: apiError("too_large") };
      chunks.push(chunk);
    }
  }

  try {
    return { ok: true, value: JSON.parse(new TextDecoder().decode(Buffer.concat(chunks))) };
  } catch {
    return { ok: false, response: apiError("invalid_request") };
  }
}
