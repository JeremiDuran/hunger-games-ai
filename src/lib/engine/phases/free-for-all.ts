/** A fight of three or four tributes without any allies among them. Everybody fights, and nobody has to survive. */

import type { CombatLethality } from "@/types/setup";
import { FREE_FOR_ALL_CONTINUE_CHANCE, FREE_FOR_ALL_MUTUAL_KILL_CHANCE } from "../constants";
import { pickBehavior } from "../behaviors";
import { applyBiometricDelta } from "../biometrics";
import { resolve1v1Clash } from "../combat/calculus";
import { getItemName } from "../items/buffs";
import { dropInventoryOnDeath } from "../items/lifecycle";
import type { PRNG } from "../prng";
import type { EngineTribute, TributeStateDelta } from "../types";

export interface FreeForAllResult {
  updatedTributes: EngineTribute[];
  stateDeltas: Record<string, TributeStateDelta>;
  /** In the order in which they died. */
  victimIds: string[];
  /** Everyone who killed someone. They can be among the victims. */
  killerIds: string[];
  narrativeNotes: string;
}

/**
 * A chain of duels. Losers are out of the fight, dead or wounded, and the winner can meet the next one.
 * The duels go on until everybody has fought, and then as long as nobody breaks it off.
 */
export function resolveFreeForAll(
  tributes: EngineTribute[],
  context: { prng: PRNG; lethality: CombatLethality; livingCount: number }
): FreeForAllResult {
  const { prng } = context;
  const current = new Map(tributes.map((tribute) => [tribute.id, tribute]));
  const details = new Map<string, Pick<TributeStateDelta, "fightResult" | "isFatal" | "killerId" | "behavior">>();
  const destroyed = new Map<string, string[]>();
  const victimIds: string[] = [];
  const killerIds = new Set<string>();
  const notes: string[] = [];

  let standingIds = prng.shuffle(tributes.map(({ id }) => id));
  const waitingIds = new Set(standingIds);

  const recordDeath = (victimId: string, killerId: string) => {
    details.set(victimId, { fightResult: "lost", isFatal: true, killerId });
    victimIds.push(victimId);
    killerIds.add(killerId);
    standingIds = standingIds.filter((id) => id !== victimId);
  };

  while (standingIds.length > 1 && (waitingIds.size > 0 || prng.nextBoolean(FREE_FOR_ALL_CONTINUE_CHANCE))) {
    // Whoever has not fought yet comes first.
    const attackerId = standingIds.find((id) => waitingIds.has(id)) ?? standingIds[0];
    const targetId = prng.pickOne(standingIds.filter((id) => id !== attackerId));
    waitingIds.delete(attackerId);
    waitingIds.delete(targetId);

    // Everyone who stands is in the map.
    const clash = resolve1v1Clash(current.get(attackerId)!, current.get(targetId)!, context);
    const { victorId, loserId, updatedVictor, updatedLoser } = clash;
    current.set(victorId, updatedVictor);
    current.set(loserId, updatedLoser);
    for (const [id, { itemsDestroyed }] of Object.entries(clash.stateDeltas)) {
      if (itemsDestroyed) destroyed.set(id, [...(destroyed.get(id) ?? []), ...itemsDestroyed.map(getItemName)]);
    }

    if (clash.isStandoff) {
      for (const id of [victorId, loserId]) if (!details.has(id)) details.set(id, { fightResult: "draw" });
      notes.push(clash.narrativeNotes);
      continue;
    }

    details.set(victorId, { fightResult: "won" });
    if (!clash.isFatal) {
      details.set(loserId, { fightResult: "lost" });
      standingIds = standingIds.filter((id) => id !== loserId);
      notes.push(clash.narrativeNotes);
      continue;
    }

    recordDeath(loserId, victorId);
    if (!prng.nextBoolean(FREE_FOR_ALL_MUTUAL_KILL_CHANCE)) {
      notes.push(clash.narrativeNotes);
      continue;
    }

    // The dying one takes the winner along.
    recordDeath(victorId, loserId);
    current.set(loserId, { ...updatedLoser, killCount: updatedLoser.killCount + 1 });
    current.set(victorId, {
      ...applyBiometricDelta(dropInventoryOnDeath(updatedVictor).updatedVictim, {
        survivalDelta: -(updatedVictor.biometrics.survival - 1),
        overridePhysicalTag: "fatal",
      }),
      status: "dead",
    });
    notes.push(`${updatedVictor.name} and ${updatedLoser.name} killed each other.`);
  }

  // The only one left when the others have killed each other first.
  for (const id of waitingIds) {
    const tribute = current.get(id)!; // everyone who waits is in the map
    details.set(id, { behavior: pickBehavior("watches", tribute, [], prng) });
    notes.push(`${tribute.name} was left without an opponent.`);
  }

  const stateDeltas = Object.fromEntries(
    tributes.map((before) => {
      const after = current.get(before.id)!; // nobody leaves the map
      return [before.id, { ...changesBetween(before, after, destroyed.get(before.id)), ...details.get(before.id) }];
    })
  );

  return {
    updatedTributes: [...current.values()],
    stateDeltas,
    victimIds,
    killerIds: [...killerIds],
    narrativeNotes: notes.map((note, index) => (index === 0 ? note : `Then ${note}`)).join(" "),
  };
}

/** What changed over the whole fight. Something that was won and lost again does not show up. */
function changesBetween(before: EngineTribute, after: EngineTribute, destroyed: string[] = []): TributeStateDelta {
  const gone = before.inventory.map(getItemName);
  const itemsGained = after.inventory.map(getItemName).filter((name) => !removeOne(gone, name));
  const itemsDestroyed = destroyed.filter((name) => removeOne(gone, name));
  return {
    tributeId: before.id,
    survivalDelta: after.biometrics.survival - before.biometrics.survival,
    sanityDelta: after.biometrics.sanity - before.biometrics.sanity,
    itemsGained,
    itemsLost: gone,
    itemsDestroyed,
  };
}

function removeOne(names: string[], name: string): boolean {
  const index = names.indexOf(name);
  if (index !== -1) names.splice(index, 1);
  return index !== -1;
}
