import { createClient } from "@supabase/supabase-js";
import { describe, expect, it, vi } from "vitest";
import type { Database } from "@/types/database";
import { claimAiRequest, finishAiRequest } from "../ai-requests";

/** A real client whose network layer records each request and returns the given answer. */
function fakeAdmin(body: unknown, status = 200) {
  const requests: { path: string; body: unknown }[] = [];
  const admin = createClient<Database>("http://localhost:54321", "test-key", {
    auth: { persistSession: false },
    global: {
      fetch: async (input, init) => {
        const url = new URL(String(input));
        requests.push({ path: url.pathname + url.search, body: JSON.parse(String(init?.body)) });
        return Response.json(body, { status });
      },
    },
  });
  return { admin, requests };
}

describe("claimAiRequest", () => {
  it.each([
    [true, 100, 150],
    [false, 150, 400],
  ])("sends the limits that belong to the player (guest: %s)", async (isGuest, hourly, daily) => {
    const { admin, requests } = fakeAdmin({ status: "granted", claim_id: 7 });

    expect(await claimAiRequest(admin, { userId: "user-1", isGuest, eventId: null })).toEqual({
      status: "granted",
      claim_id: 7,
    });
    expect(requests[0]).toEqual({
      path: "/rest/v1/rpc/claim_ai_request",
      body: {
        p_user_id: "user-1",
        p_is_guest: isGuest,
        p_event_id: null,
        p_user_hourly: hourly,
        p_user_daily: daily,
        p_guests_daily: 500,
        p_app_daily: 1000,
        p_event_attempts: 3,
      },
    });
  });

  it("throws when the database does not answer, so nothing is sent without permission", async () => {
    const { admin } = fakeAdmin({ code: "XX000", message: "down" }, 500);
    await expect(claimAiRequest(admin, { userId: "user-1", isGuest: true, eventId: null })).rejects.toThrow();
  });
});

describe("finishAiRequest", () => {
  it("records a failure without throwing when the database is down", async () => {
    const error = vi.spyOn(console, "error").mockImplementation(() => {});
    const { admin, requests } = fakeAdmin({ code: "XX000", message: "down" }, 500);

    await finishAiRequest(admin, 7, null);

    expect(requests[0].path).toBe("/rest/v1/usage_ledger?id=eq.7");
    expect(requests[0].body).toMatchObject({ outcome: "failed" });
    expect(error).toHaveBeenCalledOnce();
  });
});
