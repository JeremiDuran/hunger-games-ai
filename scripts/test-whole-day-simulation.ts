/**
 * Hunger Games AI — Whole Phase Simulation & Narrative Check
 *
 * Plays the opening bloodbath of a custom 18-tribute game on Supabase DEV, narrates every event
 * (granularity "full_phase"), prints the phase and checks what was saved.
 * The game is kept for inspection in the app unless PURGE_TEST_GAME=true.
 *
 * Usage: npx tsx scripts/test-whole-day-simulation.ts
 * Set OPENROUTER_DEFAULT_MODEL to try another model.
 */

import assert from "node:assert/strict";
import { createAndSaveGame } from "../src/lib/persistence/game-writes";
import { DEFAULT_RULES_STATE } from "../src/lib/schemas/setup";
import type { ArenaSetupState, TributeData } from "../src/types/setup";
import {
  createDevAdmin,
  describeNarrativeCost,
  findGamemakerId,
  loadGame,
  loadPhaseEvents,
  narratePhase,
} from "./lib/dev-games";

const CUSTOM_ROSTER: Omit<TributeData, "id" | "avatarUrl">[] = [
  // District 1
  {
    name: "Prince Herb",
    district: 1,
    gender: "male",
    personality: "Fat man that has neurotic tendencies, multiple phobias but can survive getting hit by a car.",
    physicalAspect: "Heavy-set build, neurotic demeanor, remarkably durable body capable of surviving vehicle impacts.",
  },
  {
    name: "Murr",
    district: 1,
    gender: "male",
    personality: "Ferret looking man that can act as human pinata.",
    physicalAspect: "Ferret-like features, agile, surprisingly resilient under blunt force.",
  },
  {
    name: "Q",
    district: 1,
    gender: "male",
    personality: "Avid car enthusiast and ex firefighter and bouncer. Suffers from arachnophobia, which can be used against him.",
    physicalAspect: "Burly ex-bouncer frame, firefighter stamina, visible dread around spiders.",
  },

  // District 2
  {
    name: "Ambatakum",
    district: 2,
    gender: "male",
    personality: "Hero of the hood, he become one to avenge his brother Am Kaming.",
    physicalAspect: "Athletic vigilante build, intense vengeful gaze.",
  },
  {
    name: "Brandon Curington",
    district: 2,
    gender: "male",
    personality: "He was known to be Captain Am Kaming's lost son during the fall of the Nazi Nowhere Islands. He is highly respected for his perfect barber cuts.",
    physicalAspect: "Razor-sharp hairline, impeccable grooming, disciplined combat posture.",
  },
  {
    name: "Yes King",
    district: 2,
    gender: "male",
    personality: "Yes King Jr (aka Yes king) is the leader of the King Empire. Even though Yes King had a strong running empire he is still afraid of lions, pizzas, and chickens.",
    physicalAspect: "Regal imperial swagger, easily startled by poultry, pizza, or predators.",
  },

  // District 3
  {
    name: "Evil Larry",
    district: 3,
    gender: "male",
    personality: "Black cat that will try to steal your soul.",
    physicalAspect: "Midnight black feline fur, sinister glowing sulfur-yellow eyes, razor-sharp claws.",
  },
  {
    name: "Uncanny Cat",
    district: 3,
    gender: "male",
    personality: "He is the Dark side of Canny Cat, His Dark aura covering all over his body, He can't escape from the darkness, He is permanently UNCANNY.",
    physicalAspect: "Disturbing feline silhouette shrouded in an ominous, dark aura.",
  },
  {
    name: "SneedCat",
    district: 3,
    gender: "male",
    personality: "Cat that guards Sneed's Feed and Seed and manages its Whole budget. Can solve the most complex math equations in hours.",
    physicalAspect: "Calculating farmstead cat with an analytical gaze and meticulous poise.",
  },

  // District 4
  {
    name: "Waltuh",
    district: 4,
    gender: "male",
    personality: "Also known as Heisenburger, he makes the best burgers. His pimento sandwich was shown to be stronger than a miltary base firearms.",
    physicalAspect: "Bald man with a goatee and porkpie hat, clutching legendary pimento sandwiches.",
  },
  {
    name: "Finger",
    district: 4,
    gender: "male",
    personality: "A ex cop and marine that now acts as an assasin, he posses both brain and brawn.",
    physicalAspect: "Grizzled bald veteran with a deadpan stare, lethal tactical efficiency.",
  },
  {
    name: "Jesse Pinkman(God Ki)",
    district: 4,
    gender: "male",
    personality: "He has trained with gods and now has red hair and godly strenght.",
    physicalAspect: "Radiant divine aura, spiky crimson red hair, supernatural strength.",
  },

  // District 5
  {
    name: "The Demiurge",
    district: 5,
    gender: "non_binary",
    personality: "this being half lion half snake has come to mocks the mortals about their free will. He needs to stay though, to prevent them from escaping to the spiritual realm.",
    physicalAspect: "Roaring golden lion head attached to a massive coiled serpentine body.",
  },
  {
    name: "Stickman",
    district: 5,
    gender: "male",
    personality: "Duelist, fisherman, sniper, war master. He has seen it all.",
    physicalAspect: "Minimalist two-dimensional stick figure silhouette with uncanny combat reflexes.",
  },
  {
    name: "Spooky Skeleton",
    district: 5,
    gender: "non_binary",
    personality: "A very, very, very spooky skeletal that will spook you.",
    physicalAspect: "Bleached calcium skeleton clacking audibly, radiating pure eerie energy.",
  },

  // District 6
  {
    name: "Soap Monster",
    district: 6,
    gender: "non_binary",
    personality: "A monster that eats soap or other soapy products, whenever he goes places, they will stay dirty.",
    physicalAspect: "Grubby creature leaving trails of grime while perpetually munching bars of soap.",
  },
  {
    name: "Golden Tom Pearl",
    district: 6,
    gender: "male",
    personality: "A man with a yellow skin that can eat anything.",
    physicalAspect: "Striking yellow skin, insatiable iron-lined jaw capable of consuming any matter.",
  },
  {
    name: "Elspeth",
    district: 6,
    gender: "female",
    personality: "A shadowy witch who brews potent potions and casts curses under the moonlight, her dark magic both feared and sought.",
    physicalAspect: "Robed witch draped in midnight silk, eyes glimmering with forbidden arcane brew.",
  },
];

const arena: ArenaSetupState = {
  simulationTitle: "Whole Phase Check: Sawmill Complex",
  arenaName: "Sawmill Complex",
  arenaDescription:
    "An massive industrial logging site, evyrthing is made wood, sawdust scatters all over the place, massive logs are everyhere on the ground, stacked in silos, or hanging by ropes attchd the sealing, most building are several stories high with opne windows.On the ground moving saws are prsent, unknow is their purpose.",
  hazards: { enableBloodbath: true, enableMuttations: true, enableDisasters: true, enableSponsorDrops: true },
  pacing: "cinematic",
};

const itemName = (item: { name: string } | string) => (typeof item === "string" ? item : item.name);

async function main() {
  const admin = createDevAdmin();
  const userId = await findGamemakerId(admin);

  const { gameId, phaseResult } = await createAndSaveGame(admin, {
    userId,
    arena,
    rules: { ...DEFAULT_RULES_STATE, turnGranularity: "full_phase", narrativeVoice: "gamemaker_log" },
    tributes: CUSTOM_ROSTER.map((tribute, index) => ({ ...tribute, id: `t-${index}`, avatarUrl: null })),
    limits: null,
  });
  console.log(`Game ${gameId}: ${phaseResult.events.length} events, ${phaseResult.fallenTributeIds.length} fallen`);

  try {
    const results = await narratePhase(admin, phaseResult.phaseId);
    const generated = results.filter(({ isFallback }) => !isFallback).length;

    const { game, roster, phases } = await loadGame(admin, gameId);
    const events = await loadPhaseEvents(admin, phaseResult.phaseId);
    const names = new Map(roster.map((tribute) => [tribute.id, tribute.name]));

    console.log("\nThe opening bloodbath");
    for (const event of events) {
      const who = event.tribute_ids.map((id) => names.get(id)).join(", ");
      const fallen = event.victim_ids?.length ? ` | fallen: ${event.victim_ids.map((id) => names.get(id)).join(", ")}` : "";
      console.log(`#${event.event_order} ${event.event_category} (${who})${fallen}\n   ${event.narrative_text || "(no narrative yet)"}`);
    }

    assert.equal(events.length, phaseResult.events.length);
    assert.equal(events.filter((event) => event.narrative_text !== "").length, generated, "fallback text is never saved");
    assert.equal(phases.length, 1, "the next phase waits for the player");

    const alive = roster.filter((tribute) => tribute.status === "alive");
    const dead = roster.filter((tribute) => tribute.status === "dead");
    assert.equal(alive.length + dead.length, CUSTOM_ROSTER.length);
    assert.equal(game.alive_count, alive.length);
    assert.ok(dead.every((tribute) => (tribute.placement ?? 0) >= 2));
    assert.ok(alive.every((tribute) => tribute.placement === null));

    // Survivors keep what they looted, unless they used, lost or broke it in the same phase.
    for (const { stateDeltas } of phaseResult.events) {
      for (const [tributeId, delta] of Object.entries(stateDeltas)) {
        const tribute = phaseResult.updatedTributes.get(tributeId);
        if (tribute?.status !== "alive") continue;
        const gone = [...(delta.itemsConsumed ?? []), ...(delta.itemsLost ?? []), ...(delta.itemsDestroyed ?? [])].map(itemName);
        const kept = tribute.inventory.map(itemName);
        for (const item of (delta.itemsGained ?? []).map(itemName)) {
          assert.ok(gone.includes(item) || kept.includes(item), `${tribute.name} should still have ${item}`);
        }
      }
    }
    console.log(`\n${describeNarrativeCost(results)}`);
    console.log(`PASS: ${generated} narratives saved, ${results.length - generated} fallbacks left for a later retry`);
  } finally {
    if (process.env.PURGE_TEST_GAME === "true") {
      await admin.from("games").delete().eq("id", gameId).throwOnError();
      console.log(`Deleted test game ${gameId}`);
    } else {
      console.log(`Kept game ${gameId} on Supabase DEV`);
    }
  }
}

main().catch((error: unknown) => {
  console.error("FAILED", error);
  process.exitCode = 1;
});
