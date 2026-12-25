---
name: simulation-engine
description: >-
  Use this skill when working with, querying, modifying, debugging, or extending
  the Hunger Games AI simulation engine (procedural generation, phase lifecycle,
  combat calculus, biometrics, items lifecycle, slot matchmaking, alliances,
  PRNG seed determinism, database adapters, or narrative serialization).
  Provides instant lookup tables, key formulas, file maps, and direct links
  to comprehensive engine docs in docs/.
---

# Hunger Games AI — Simulation Engine Skill & Cheat Sheet

This skill provides an immediate, token-efficient cheatsheet for navigating and working with the deterministic simulation engine located at [`src/lib/engine/`](../../../src/lib/engine/).

For the exhaustive mathematical and architectural specification, read the master document:
👉 **[`docs/simulation_engine_reference.md`](../../../docs/simulation_engine_reference.md)**

---

## 1. Quick File & Function Lookup Matrix

Need to inspect, modify, or debug a simulation feature? Find the exact file and entry point below:

| Feature / Subsystem | File (`src/lib/engine/`) | Key Functions |
| :--- | :--- | :--- |
| **Phase Orchestration** | [`orchestrator.ts`](../../../src/lib/engine/orchestrator.ts) | `advanceGamePhase()`, `computeNextPhaseStep()`, `assertOneEventPerTribute()`, `generateDeterministicUuid()` |
| **Phase Resolvers** | [`phases/`](../../../src/lib/engine/phases/) | `getPhaseResolver()` → `bloodbath`, `day`, `night`, `feast`, `special` |
| **Night Events** | [`phases/night-encounters.ts`](../../../src/lib/engine/phases/night-encounters.ts) | `createNight()` → `resolveLone()`, `resolvePair()`, `resolveCamp()`; weights in `NIGHT_ENCOUNTER_WEIGHTS`, dangers and hiding places from `getArenaNight()` |
| **Slot Matchmaker** | [`matchmaker.ts`](../../../src/lib/engine/matchmaker.ts) | `partitionTributesIntoEncounters()`, `groupTributes()` |
| **Biometrics (HP & Sanity)** | [`biometrics.ts`](../../../src/lib/engine/biometrics.ts) | `clampBiometric()`, `evaluatePhysicalTag()`, `evaluateMentalTag()`, `applyBiometricDelta()` |
| **Combat Calculus (1v1)** | [`combat/calculus.ts`](../../../src/lib/engine/combat/calculus.ts) | `calculateTotalCombatPower()`, `calculateWinProbability()`, `resolve1v1Clash()` |
| **Lethality Scaling** | [`combat/lethality.ts`](../../../src/lib/engine/combat/lethality.ts) | `scaleDamageByLethality()`, `getCriticalFatalProbability()`, `getStandoffProbability()`; both also depend on how many tributes are left (`ENDGAME_PRESSURE`) |
| **Specialized Encounters** | [`combat/phase-calculus.ts`](../../../src/lib/engine/combat/phase-calculus.ts) | `resolveBloodbathHornClash()`, `resolveBloodbathCareerSweep()`, `resolveDaySkirmish()`, `resolveNightAmbush()`, `resolveNightExposure()`, `resolveFeastDuel()`, `resolveArenaHazardAoE()`, `resolveMuttationSwarm()` |
| **Item Buffs & Tiers** | [`items/buffs.ts`](../../../src/lib/engine/items/buffs.ts) | `calculateWeaponBonus()`, `calculateArmorMitigation()`, `normalizeItems()` |
| **Item Lifecycle & Loot** | [`items/lifecycle.ts`](../../../src/lib/engine/items/lifecycle.ts) | `claimItem()`, `stealItem()`, `destroyItem()`, `dropInventoryOnDeath()` |
| **Procedural Item Gen** | [`items/synthesizer.ts`](../../../src/lib/engine/items/synthesizer.ts) | `synthesizeItem()` — thematic items from arena keywords, no static catalog |
| **Arena Thematics & NPCs** | [`thematics/`](../../../src/lib/engine/thematics/) | `synthesizeArenaCataclysm()`, `pickArenaHazard()` (danger of one encounter), `synthesizeThemedArenaNpcs()`, `pickArenaNpc()` (one encounter; remembers at most `MAX_KNOWN_NPCS`), `synthesizeSingleNpcFromDescription()`, `synthesizeNpcBatchFromDescription()`. Cut player text only with `getArenaSnippet()`: `slice` can halve an emoji, which Postgres refuses |
| **Alliances & Betrayals** | [`alliances.ts`](../../../src/lib/engine/alliances.ts) | `bootstrapInitialAlliances()`, `calculateTributeAffinity()`, `calculateAllianceCohesion()`, `evaluateAllianceStrain()`, `betrayAlliance()`, `recruitTributeToAlliance()`, `syncDegradedAlliances()` |
| **Seeded PRNG** | [`prng.ts`](../../../src/lib/engine/prng.ts) | `createPRNG()`, `hashStringToSeed()` |
| **Database Adapters** | [`adapters.ts`](../../../src/lib/engine/adapters.ts) | `dbGameStateToEngine()`, `initializeEngineRoster()`, `dbTributeToEngine()`, `engineTributeToDbUpdate()`, `enginePhaseResultToDbPayloads()` |
| **Behavior Tags** | [`behaviors.ts`](../../../src/lib/engine/behaviors.ts) | `assignBehaviors()` (one random tag for everyone in every event), `pickBehavior()` (tags that a resolver picks), `getMoment()` with `notIn` (leaves out tags that would spoil a finale or an arena event), catalog of texts for the storyteller |
| **Free-for-Alls** | [`phases/free-for-all.ts`](../../../src/lib/engine/phases/free-for-all.ts) | `resolveFreeForAll()`: 3–4 tributes without allies all fight, 0–4 deaths, mutual kills |
| **Fights with Bystanders** | [`phases/group-fight.ts`](../../../src/lib/engine/phases/group-fight.ts) | `resolveGroupFight()`: the others help, desert (which ends their alliance), freeze or watch |
| **Narrative Payload** | [`narrative-serializer.ts`](../../../src/lib/engine/narrative-serializer.ts) | `serializeEventToNarrativePayload()`, `computeParticipantRole()` |
| **Event Details for the Storyteller** | [`event-context.ts`](../../../src/lib/engine/event-context.ts) | `withStateBefore()` (every event needs it, with the tributes as they were **before** it), `describeThreat()`, `addStakes()` (the last two, and the death that ends the game) |
| **Constants & Thresholds** | [`constants.ts`](../../../src/lib/engine/constants.ts) | Central numerical constants (zero magic numbers) |

---

## 2. Core Invariants & Rules

When writing or changing code in `src/lib/engine`:

1. **Dead Tributes Cannot Act**: Only tributes with `status === "alive"` can participate in phase events.
2. **Exactly One Event per Tribute**: Every living tribute is in one event of each phase, never none and never two. `advanceGamePhase` refuses any other result with `assertOneEventPerTribute`. Extras such as sponsor gifts join the event the tribute already has.
3. **Pure Functions & Immutability**: Resolvers return fresh clones of `EngineTribute` and `EngineGameState`. Never mutate in-place.
4. **Deterministic PRNG**: Never use `Math.random()`. Pass the `prng` instance (`Mulberry32`) down to all roll functions.
5. **A Game Has a Victor**: `advanceGamePhase` rolls a phase again when nobody survives it, unless the rule is `no_victors`. Resolvers do not have to care.
6. **No AI in Combat Rolls**: Never call OpenRouter or LLMs to determine whether an attack hits, who survives, or what items drop. AI is used solely for narrative prose generation on the completed state transition.

---

## 3. Mathematical Formulas Cheat Sheet

### Combat Power
$$\text{BasePower} = (\text{Survival} \times 0.6) + (\text{Sanity} \times 0.4)$$
$$\text{TotalPower} = \text{BasePower} \times (1 + \text{WeaponBonus} + \text{ToolBonus}) \times \text{ConditionMult} \times \text{AmbushMult}(1.25) \times \text{NumericalMult}(1.40)$$

### Win Probability (Bradley-Terry)
$$P(A \text{ wins}) = \frac{\text{Power}_A^{1.5}}{\text{Power}_A^{1.5} + \text{Power}_B^{1.5}}$$

### Biometric Tags & Gauges
* **Survival ($0$ to $100$)**:
  * $\le 0 \to$ `fatal` (Status becomes `"dead"`)
  * $1–29 \to$ `critically_injured`
  * $30–54 \to$ `wounded`
  * $55–79 \to$ `scratched`
  * $80–100 \to$ `unscathed`
* **Sanity ($0$ to $100$)**:
  * $< 15 \to$ `manic` / `delirious`
  * $15–34 \to$ `paranoid` ($<25$ triggers backstab risk)
  * $35–54 \to$ `anxious`
  * $55–79 \to$ `composed`
  * $80–100 \to$ `resolute` ($>75$ grants tactical composure)

### Alliance Cohesion & Affinity
* **Affinity**: Same District ($+75$), Career District ($+60$), Paranoia ($-40$).
* **Cohesion ($0$ to $100$)**:
  $$\text{Cohesion} = 55 + \text{DistrictBonus}(+25) + \text{CareerBonus}(+20) + \frac{\text{AvgSanity} - 50}{2} - \text{ParanoiaPenalty}(-35)$$

---

## 4. Common Workflows

### Advancing a Match Phase
```typescript
import { advanceGamePhase } from "@/lib/engine";

const { phaseResult, nextGameState } = advanceGamePhase({
  gameState: currentEngineGameState,
});
```

### Live DB Tests
Scripts that touch Supabase DEV must follow the **Zero Database Residue** protocol and canonical benchmark roster in [`AGENTS.md`](../../../AGENTS.md) §5 (create → execute → assert → unconditional `finally` cleanup).

### Testing the Engine
Run the full simulation test suite:
```powershell
npm test
```
To run only engine-specific tests:
```powershell
npx vitest run src/lib/engine
```
