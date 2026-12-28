import { createClient } from "@supabase/supabase-js";
import { describe, expect, it } from "vitest";
import type { Database } from "@/types/database";
import { hasUnrequestedEvents, loadEventNarrative, markEventRequested } from "../narratives";

const ref = { gameId: "game-1", eventId: "event-1" };

const eventRow = {
  id: "event-1",
  game_id: "game-1",
  phase_id: "phase-1",
  event_order: 3,
  event_category: "combat",
  outcome_type: "death",
  tribute_ids: ["t-1", "t-2"],
  killer_ids: ["t-1"],
  victim_ids: ["t-2"],
  narrative_text: "",
  state_delta: { "t-2": { tributeId: "t-2", survivalDelta: -50, sanityDelta: 0, isFatal: true } },
  thematic_context: { itemContested: "Bow" },
  game: {
    title: "The Lava Trials",
    arena_name: "Caldera",
    arena_description: "Rivers of lava.",
    settings: { narrative_voice: "gamemaker_log" },
    narrator: "premium",
  },
};

const tributeRow = (id: string, name: string) => ({
  id,
  game_id: "game-1",
  name,
  district: 1,
  status: "alive",
  kill_count: 0,
  stats: {},
  inventory: [],
});

/** A real client whose network layer answers from `tables` and records every request. An answer may depend on the URL. */
function fakeClient(tables: Record<string, unknown>) {
  const requests: { method: string; url: URL; body: unknown }[] = [];
  const client = createClient<Database>("http://localhost:54321", "test-key", {
    auth: { persistSession: false },
    global: {
      fetch: async (input, init) => {
        const url = new URL(String(input));
        requests.push({ method: init?.method ?? "GET", url, body: init?.body ? JSON.parse(String(init.body)) : null });
        const answer = tables[url.pathname.split("/").at(-1) ?? ""] ?? [];
        return Response.json(typeof answer === "function" ? answer(url) : answer);
      },
    },
  });
  return { client, requests };
}

describe("loadEventNarrative", () => {
  it("builds the prompt data from the saved rows", async () => {
    const { client, requests } = fakeClient({
      game_phase_events: [eventRow],
      tributes: [tributeRow("t-1", "Cato"), tributeRow("t-2", "Thresh")],
    });

    const narrative = await loadEventNarrative(client, ref);

    expect(requests[0].url.searchParams.get("game_id")).toBe("eq.game-1");
    expect(requests[0].url.searchParams.get("game.deleted_at")).toBe("is.null");
    expect(narrative).toMatchObject({ savedText: "", narrator: "premium" });
    expect(narrative?.request).toMatchObject({
      simulationTitle: "The Lava Trials",
      arenaName: "Caldera",
      narrativeVoice: "gamemaker_log",
      participants: [
        { name: "Cato", role: "killer" },
        { name: "Thresh", role: "victim" },
      ],
      stateDelta: { fatalities: ["t-2"] },
      thematicContext: { itemContested: "Bow" },
    });
  });

  it("returns null when the event is not visible to this user", async () => {
    const { client } = fakeClient({});
    expect(await loadEventNarrative(client, ref)).toBeNull();
  });

  it.each([
    ["too early while an earlier event is waiting", [{ id: "event-0" }], true],
    ["next once all earlier events were asked for", [], false],
  ])("says that an event is %s", async (_label, waiting, isTooEarly) => {
    const { client, requests } = fakeClient({
      game_phase_events: (url: URL) => (url.searchParams.has("event_order") ? waiting : [eventRow]),
      tributes: [tributeRow("t-1", "Cato"), tributeRow("t-2", "Thresh")],
    });

    expect((await loadEventNarrative(client, ref))?.isTooEarly).toBe(isTooEarly);

    const check = requests.find(({ url }) => url.searchParams.has("event_order"))?.url.searchParams;
    expect(check?.get("phase_id")).toBe("eq.phase-1");
    expect(check?.get("event_order")).toBe("lt.3");
    expect(check?.get("requested_at")).toBe("is.null");
  });
});

describe("hasUnrequestedEvents", () => {
  it("looks at the whole phase when no order is given", async () => {
    const { client, requests } = fakeClient({ game_phase_events: [{ id: "event-9" }] });
    expect(await hasUnrequestedEvents(client, "phase-1")).toBe(true);
    expect(requests[0].url.searchParams.has("event_order")).toBe(false);
  });
});

describe("markEventRequested", () => {
  it("keeps the time of the first request", async () => {
    const { client, requests } = fakeClient({});
    await markEventRequested(client, "event-1");
    expect(requests).toHaveLength(1);
    expect(requests[0]).toMatchObject({ method: "PATCH", body: { requested_at: expect.any(String) } });
    expect(requests[0].url.searchParams.get("id")).toBe("eq.event-1");
    expect(requests[0].url.searchParams.get("requested_at")).toBe("is.null");
  });
});
