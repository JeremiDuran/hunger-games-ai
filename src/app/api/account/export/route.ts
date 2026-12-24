/** GET /api/account/export: a JSON file with everything the app stores about the signed-in user. */

import type { NextRequest } from "next/server";
import { apiError, authorizeRequest } from "@/lib/api/request";
import { claimExport, exportAccount } from "@/lib/dal/account-export";
import { logError } from "@/lib/log-error";
import { logSecurityEvent } from "@/lib/security-log";

export async function GET(req: NextRequest) {
  const auth = await authorizeRequest(req);
  if (!auth.ok) return auth.response;

  const { user } = auth;
  try {
    if (!(await claimExport(user.id))) return apiError("limit_reached");
  } catch (error) {
    logError("[api/account/export] Could not check the limit", error, { userId: user.id });
    return apiError("unexpected");
  }
  logSecurityEvent("data_exported", { userId: user.id });

  const parts = exportAccount(user);
  const encoder = new TextEncoder();

  const file = new ReadableStream<Uint8Array>({
    async pull(controller) {
      try {
        const { done, value } = await parts.next();
        if (done) controller.close();
        else controller.enqueue(encoder.encode(value));
      } catch (error) {
        logError("[api/account/export] Export failed", error, { userId: user.id });
        // Breaks the download off, so an incomplete file is never mistaken for a full one.
        controller.error(error);
      }
    },
    async cancel() {
      await parts.return(undefined);
    },
  });

  return new Response(file, {
    headers: {
      "Content-Type": "application/json; charset=utf-8",
      "Content-Disposition": `attachment; filename="hunger-games-ai-data-${new Date().toISOString().slice(0, 10)}.json"`,
    },
  });
}
