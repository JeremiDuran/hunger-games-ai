import { createClient } from "@supabase/supabase-js";
import { describe, expect, it } from "vitest";
import type { Database } from "@/types/database";
import { loadEventNarrative, saveNarrative } from "../narratives";

const ref = { gameId: "game-1", eventId: "event-1" };

const eventRow = {
  id: "event-1",
  game_id: "game-1",
  phase_id: "phase-1",
  event_order: 1,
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

/** A real client whose network layer answers from `tables` and records every request. */
function fakeClient(tables: Record<string, unknown>) {
  const requests: { method: string; url: URL; body: unknown }[] = [];
  const client = createClient<Database>("http://localhost:54321", "test-key", {
    auth: { persistSession: false },
    global: {
      fetch: async (input, init) => {
        const url = new URL(String(input));
        requests.push({ method: init?.method ?? "GET", url, body: init?.body ? JSON.parse(String(init.body)) : null });
        return Response.json(tables[url.pathname.split("/").at(-1) ?? ""] ?? []);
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
    expect(narrative?.savedText).toBe("");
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
});

describe("saveNarrative", () => {
  it("only writes to an event that has no narrative yet", async () => {
    const { client, requests } = fakeClient({});
    await saveNarrative(client, ref, { text: "Cato wins.", model: "test/free-model" });

    const [{ method, url, body }] = requests;
    expect(method).toBe("PATCH");
    expect(body).toEqual({ narrative_text: "Cato wins.", narrative_model: "test/free-model" });
    expect(Object.fromEntries(url.searchParams)).toMatchObject({
      id: "eq.event-1",
      game_id: "eq.game-1",
      narrative_text: "eq.",
    });
  });
});
