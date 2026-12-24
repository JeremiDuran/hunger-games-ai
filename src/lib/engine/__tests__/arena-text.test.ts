import { describe, expect, it } from "vitest";
import { DEFAULT_RULES_STATE } from "@/lib/schemas/setup";
import { MAX_KNOWN_NPCS } from "../constants";
import { createPRNG } from "../prng";
import { synthesizeArenaCataclysm } from "../thematics/arena-synthesizer";
import { pickArenaNpc, synthesizeSingleNpcFromDescription } from "../thematics/npc-generator";
import type { EngineGameSettings } from "../types";

// The largest list of invented mutts that the database accepts.
const MAX_NPC_BYTES = 32 * 1024;

const newSettings = (): EngineGameSettings => ({
  ...DEFAULT_RULES_STATE,
  enableBloodbath: true,
  enableMuttations: true,
  enableDisasters: true,
  enableSponsorDrops: true,
  customNpcs: [],
});

describe("names and descriptions made from the arena text", () => {
  it("never contain half a character, wherever an emoji stands", () => {
    for (let position = 0; position <= 120; position++) {
      const arenaDescription = `${"x".repeat(position)}🌋 and quiet`;
      for (let seed = 0; seed < 5; seed++) {
        const params = { arenaName: "Zzz", arenaDescription, prng: createPRNG(`${position}-${seed}`) };
        const texts = JSON.stringify([synthesizeSingleNpcFromDescription(params), synthesizeArenaCataclysm(params)]);
        // JSON writes half a character as an escape such as \ud83c.
        expect(texts, `emoji at ${position}`).not.toMatch(/\\ud[89a-f]/);
      }
    }
  });

  it.each([
    ["one endless word", "Q".repeat(1200)],
    ["characters of 4 bytes", "🌋".repeat(600)],
    ["many different words", Array.from({ length: 200 }, (_, i) => `word${i}`).join(" ")],
  ])("stay small enough to be saved with a very long game: %s", (_label, arenaDescription) => {
    const settings = newSettings();
    const prng = createPRNG("long-game");
    for (let encounter = 0; encounter < 500; encounter++) {
      pickArenaNpc({ settings, arenaName: "Zzz", arenaDescription, prng });
    }
    expect(settings.customNpcs?.length).toBeLessThanOrEqual(MAX_KNOWN_NPCS);
    expect(Buffer.byteLength(JSON.stringify(settings.customNpcs))).toBeLessThan(MAX_NPC_BYTES);
  });
});
