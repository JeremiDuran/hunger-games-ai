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
    ["standard", 1],
    ["premium", 4],
  ] as const)("sends the price of the %s narrator and every limit", async (narrator, price) => {
    const { admin, requests } = fakeAdmin({ status: "granted", claim_id: 7, credits_left: 99 });

    expect(await claimAiRequest(admin, { userId: "user-1", story: { eventId: "event-1", narrator } })).toEqual({
      status: "granted",
      claim_id: 7,
      credits_left: 99,
    });
    expect(requests[0]).toEqual({
      path: "/rest/v1/rpc/claim_ai_request",
      body: {
        p_user_id: "user-1",
        p_event_id: "event-1",
        p_credits: price,
        p_user_hourly: 300,
        p_event_attempts: 3,
        p_app_daily_usd: 0.5,
      },
    });
  });

  it("asks no credits for the Cornucopia", async () => {
    const { admin, requests } = fakeAdmin({ status: "granted", claim_id: 7, credits_left: 100 });
    await claimAiRequest(admin, { userId: "user-1", story: null });
    expect(requests[0].body).toMatchObject({ p_event_id: null, p_credits: 0 });
  });

  it("throws when the database does not answer, so nothing is sent without permission", async () => {
    const { admin } = fakeAdmin({ code: "XX000", message: "down" }, 500);
    await expect(claimAiRequest(admin, { userId: "user-1", story: null })).rejects.toThrow();
  });
});

describe("finishAiRequest", () => {
  it("sends the text together with what it used", async () => {
    const { admin, requests } = fakeAdmin(1);
    const usage = { model: "test/model", inputTokens: 600, outputTokens: 80, costUsd: 0.00006 };

    await finishAiRequest(admin, 7, { usage, text: "Rue climbs." });

    expect(requests[0]).toEqual({
      path: "/rest/v1/rpc/finish_ai_request",
      body: {
        p_claim_id: 7,
        p_usage: { model: "test/model", input_tokens: 600, output_tokens: 80, cost_usd: 0.00006 },
        p_text: "Rue climbs.",
      },
    });
  });

  it("counts a careful amount when OpenRouter does not name the cost", async () => {
    const { admin, requests } = fakeAdmin(1);
    await finishAiRequest(admin, 7, { usage: { model: "test/model" } });
    expect(requests[0].body).toMatchObject({ p_usage: { cost_usd: 0.0005 }, p_text: null });
  });

  it("counts a careful amount for a failed request, which names no model", async () => {
    const { admin, requests } = fakeAdmin(0);
    await finishAiRequest(admin, 7, null);
    expect(requests[0].body).toEqual({ p_claim_id: 7, p_usage: { cost_usd: 0.0005 }, p_text: null });
  });

  it("does not throw when the database is down", async () => {
    const error = vi.spyOn(console, "error").mockImplementation(() => {});
    const { admin } = fakeAdmin({ code: "XX000", message: "down" }, 500);

    await finishAiRequest(admin, 7, null);

    expect(error).toHaveBeenCalledOnce();
  });
});
