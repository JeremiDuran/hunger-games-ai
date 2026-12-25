# Hunger Games AI — Master Simulation Engine Technical Reference

> **Document Status**: Authoritative Technical & Gameplay Engine Specification  
> **Last Updated**: 2026-09-02  
> **Target Audience**: AI Agents, Backend Developers, Game Designers  
> **Code Location**: [`src/lib/engine/`](../src/lib/engine)  
> **Related Documents**: [`event_system_and_simulation_engine.md`](./event_system_and_simulation_engine.md), [`database_schema.md`](./database_schema.md), [`simulation_rules_and_customizations.md`](./simulation_rules_and_customizations.md), [`live_arena_design.md`](./live_arena_design.md)

---

## 1. Executive Summary & Core Philosophy

The Hunger Games AI simulation engine is a **purely deterministic procedural state machine** written in TypeScript. It computes all arena events, combat outcomes, tribute biometrics, inventory transactions, alliance pacts, and fatalities in memory.

### Core Architectural Axioms
1. **The LLM Never Decides Outcomes**: Large Language Models act strictly as sensory broadcasters and storytellers (`src/lib/ai.ts`). All combat rolls, item loot, wounds, alliances, and deaths are calculated mathematically before any AI call is triggered.
2. **Deterministic Reproducibility via PRNG**: Given the same match seed, game settings, and initial tribute roster, every phase advances through identical encounters, rolls, and outcomes.
3. **Slot-Constrained Mathematical Partitions**: Every encounter strictly bounds tributes to $[1, 4]$ and environmental NPCs/hazards to $[0, 2]$.
4. **Zero-Residue Persistence Protocol**: In tests and simulation benchmarks, test matches are created, executed, and unconditionally cleaned up in a `finally` block to prevent lingering database state.

```mermaid
flowchart TD
    subgraph Inputs ["Input State"]
        GS["EngineGameState (Day, Phase, Tributes, Alliances, Settings)"]
        Seed["PRNG Seed (Mulberry32)"]
    end

    subgraph Matchmaker ["1. Slot-Based Matchmaker"]
        P["partitionTributesIntoEncounters()"]
        Encounters["1 to 4 Tributes + 0 to 2 NPCs"]
    end

    subgraph Calculus ["2. Combat & Biometric Resolvers"]
        Resolver["PhaseResolver (Bloodbath, Day, Night, Feast, Special)"]
        CombatCalc["Combat Calculus (Bradley-Terry Curve)"]
        BioCalc["Biometric Tag & Gauge Evaluator"]
        ItemCalc["Item Lifecycle State Machine"]
    end

    subgraph Output ["3. Persisted Outcome"]
        PR["EnginePhaseResult (Events, Fallen, Updated Tributes, Victory)"]
        DB["Postgres (tributes, game_phases, game_phase_events, game_alliances)"]
        AI["AI Storyteller Payload (src/lib/ai.ts)"]
    end

    Inputs --> Matchmaker
    Matchmaker --> Calculus
    Calculus --> Output
    PR --> DB
    PR --> AI
```

---

## 2. Engine Module Directory & Architecture Map

All simulation code is isolated within [`src/lib/engine/`](../src/lib/engine):

| File / Subdirectory | Purpose & Primary Exports | Key Responsibilities |
| :--- | :--- | :--- |
| [`index.ts`](../src/lib/engine/index.ts) | Public API barrel export | Re-exports all domain types, resolvers, adapters, biometrics, and PRNG. |
| [`types.ts`](../src/lib/engine/types.ts) | Engine Domain Types | `EngineTribute`, `EngineGameState`, `EnginePhaseResult`, `EngineEventOutcome`, `EncounterSlotFormation`. |
| [`constants.ts`](../src/lib/engine/constants.ts) | Numerical Constants & Thresholds | Gauge thresholds, lethality multipliers, alliance limits, sponsor drop rates. |
| [`prng.ts`](../src/lib/engine/prng.ts) | Seedable PRNG Engine | `Mulberry32PRNG`, `createPRNG`, `hashStringToSeed`, `generateDeterministicUuid`. |
| [`biometrics.ts`](../src/lib/engine/biometrics.ts) | Biometric State Machine | `clampBiometric`, `evaluatePhysicalTag`, `evaluateMentalTag`, `applyBiometricDelta`. |
| [`alliances.ts`](../src/lib/engine/alliances.ts) | Alliance & Cohesion Manager | `calculateTributeAffinity`, `calculateAllianceCohesion`, `evaluateAllianceBetrayalRisk`. |
| [`matchmaker.ts`](../src/lib/engine/matchmaker.ts) | Slot Partitioner & Formation Engine | `partitionTributesIntoEncounters`, `groupTributes`. |
| [`orchestrator.ts`](../src/lib/engine/orchestrator.ts) | Master Phase Advancement | `advanceGamePhase`, `assertOneEventPerTribute`. |
| [`adapters.ts`](../src/lib/engine/adapters.ts) | Supabase $\leftrightarrow$ Engine Converters | `dbTributeToEngine`, `engineTributeToDbUpdate`, `enginePhaseResultToDbInserts`. |
| [`narrative-serializer.ts`](../src/lib/engine/narrative-serializer.ts) | AI Storyteller Payload Builder | `serializeEventToNarrativePayload`, `computeParticipantRole`. |
| [`combat/calculus.ts`](../src/lib/engine/combat/calculus.ts) | General Combat Power & 1v1 Clash | `calculateTotalCombatPower`, `calculateWinProbability`, `resolve1v1Clash`. |
| [`combat/lethality.ts`](../src/lib/engine/combat/lethality.ts) | Lethality Calibration Curves | `scaleDamageByLethality`, `getCriticalFatalProbability`, `getStandoffProbability`. |
| [`combat/phase-calculus.ts`](../src/lib/engine/combat/phase-calculus.ts) | Specialized Encounter Resolvers | `resolveBloodbathHornClash`, `resolveNightAmbush`, `resolveHazardEncounter`. |
| [`items/types.ts`](../src/lib/engine/items/types.ts) | Item Domain Contracts | `EngineItem`, `ItemCategory`, `ItemTier`, `ItemLifecycleState`. |
| [`items/buffs.ts`](../src/lib/engine/items/buffs.ts) | Tier Multipliers & Modifiers | `calculateWeaponBonus`, `calculateArmorMitigation`, `normalizeItems`. |
| [`items/lifecycle.ts`](../src/lib/engine/items/lifecycle.ts) | Inventory State Transitions | `claimItem`, `stealItem`, `destroyItem`, `dropInventoryOnDeath`, `consumeItem`. |
| [`items/synthesizer.ts`](../src/lib/engine/items/synthesizer.ts) | Dynamic Procedural Loot Generator | `generateThematicItemsForArena`, `generateSponsorDropItem`. |
| [`phases/`](../src/lib/engine/phases) | Concrete Phase Implementations | `bloodbath.ts`, `day.ts`, `night.ts`, `feast.ts`, `special.ts`, `index.ts`. |

---

## 3. Tribute Biometric State Model

Instead of traditional RPG stats (STR, DEX, INT), each tribute is tracked by two continuous **0 to 100** behavioral gauges and qualitative tags.

```
       0                      30              55            80             100
SURVIVAL: [ Fatal 💀 ]-------[ Crit. Injured ]---[ Wounded ]---[ Scratched ]---[ Unscathed 🛡️ ]
SANITY:   [ Manic / Delirious ]--[ Paranoid ⚡ ]---[ Anxious ]---[ Composed ]----[ Resolute 🧠 ]
       0                      15              35            55             80
```

### 3.1 The `Survival` Gauge (Physical Vitality)
- **Baseline**: 50.0 (Arena start).
- **Bounds**: `[0, 100]`, clamped to 1 decimal place.
- **Death Threshold**: If $\text{Survival} \le 0$, `status` immediately flips to `"dead"` and `physicalTag = "fatal"`.

```typescript
export function evaluatePhysicalTag(survival: number): PhysicalConditionTag {
  if (survival <= 0) return "fatal";
  if (survival >= 80) return "unscathed";
  if (survival >= 55) return "scratched";
  if (survival >= 30) return "wounded";
  return "critically_injured"; // 1 to 29
}
```

### 3.2 The `Sanity` Gauge (Psychological Fortitude)
- **Baseline**: 50.0.
- **Bounds**: `[0, 100]`, clamped to 1 decimal place.
- **Behavioral Thresholds**:
  - `Sanity < 25`: **Paranoia State** (`isTributeParanoid`). Unlocks backstabs against allies, panic fires, hallucinations, and reckless attacks.
  - `Sanity < 15`: **Manic State** (`isTributeManic`). Severe combat penalty (-15% combat power).
  - `Sanity >= 75`: **Tactical Composure** (`isTributeTacticallyResolute`). +15% tactical focus bonus in combat rolls.

```typescript
export function evaluateMentalTag(sanity: number): MentalConditionTag {
  if (sanity >= 80) return "resolute";
  if (sanity >= 55) return "composed";
  if (sanity >= 35) return "anxious";
  if (sanity >= 15) return "paranoid";
  return "manic"; // 0 to 14
}
```

---

## 4. Slot Matchmaking & Encounter Formations

Every phase encounter is generated through dynamic slot matchmaking:
* **Tribute Slots**: $\min = 1, \max = 4$
* **NPC Slots**: $\min = 0, \max = 2$ (Mutts, Hazards, Beasts)

### 4.1 The Complete Encounter Formation Catalog

```
+-----------------------------------------------------------------------------------------------------+
| FORMATION TYPE            | SLOTS  | CATEGORY | FACTIONS & DESCRIPTION                              |
+-----------------------------------------------------------------------------------------------------+
| solo_forage               | 1 Trib | forage   | Solo tribute searching for wild resources or water. |
| solo_rest                 | 1 Trib | social   | Solo tribute hiding, recuperating, or scouting.     |
| solo_mishap               | 1 Trib | hazard   | Solo tribute suffering environmental accidents.     |
| solo_pve                  | 1 Trib | mutt     | 1 Tribute vs 1–2 Mutts or Hazards.                  |
+---------------------------+--------+----------+-----------------------------------------------------+
| duel_1v1                  | 2 Trib | combat   | {T1} vs {T2} direct lethal or wounding duel.        |
| standoff_1v1              | 2 Trib | combat   | {T1} vs {T2} tense armed confrontation (mercy/draw).|
| coop_pve_2                | 2 Trib | mutt     | {T1, T2} jointly fight 1–2 Mutts or Hazards.        |
| allied_camp_2             | 2 Trib | social   | Allied duo sharing shelter, fire, and sanity buff.  |
| peaceful_encounter_2      | 2 Trib | social   | Spontaneous truce between non-hostile tributes.     |
+---------------------------+--------+----------+-----------------------------------------------------+
| ffa_3way                  | 3 Trib | combat   | {T1} vs {T2} vs {T3}, everyone fights (§4.3).       |
| ambush_1v2                | 3 Trib | combat   | {T1} vs {T2, T3} (Solo ambushed by a pack).         |
| spontaneous_truce_1v2     | 3 Trib | social   | 3 tributes negotiate uneasy temporary ceasefire.    |
| coop_pve_3                | 3 Trib | mutt     | Trio cooperative stand against Mutts/Cataclysms.    |
| allied_camp_3             | 3 Trib | social   | 3 allied tributes camping together.                 |
+---------------------------+--------+----------+-----------------------------------------------------+
| ffa_4way                  | 4 Trib | combat   | {T1} vs {T2} vs {T3} vs {T4} free-for-all mayhem.   |
| squad_war_2v2             | 4 Trib | combat   | {T1, T2} vs {T3, T4} Alliance vs Alliance clash.    |
| stand_1v3                 | 4 Trib | combat   | {T1} vs {T2, T3, T4} Desperate solo last stand.     |
| asymmetric_2v1v1          | 4 Trib | combat   | {T1, T2} vs {T3} vs {T4} multi-sided skirmish.      |
| squad_pve_4way            | 4 Trib | mutt     | 4 tributes (truce or allied) fighting Alpha Mutts.  |
| allied_camp_4             | 4 Trib | social   | 4 allied tributes spending the day together.        |
+---------------------------+--------+----------+-----------------------------------------------------+
| bloodbath_horn_clash      | 2 Trib | combat   | Cornucopia mouth melee contesting high-tier weapon. |
| feast_supply_clash        | 2 Trib | combat   | Mid-game feast clash over district supply crates.   |
+-----------------------------------------------------------------------------------------------------+
```

### 4.2 Who Meets Whom by Day
The matchmaker guarantees that **100% of alive tributes** participate in an encounter each phase:
1. `groupTributes()` draws the size of each event with `DAY_GROUP_SIZE_WEIGHTS`, whatever the rules of the game: mostly 2 tributes, then 1, less often 3 or 4.
2. Each further place goes to an ally of the first tribute with `ALLIES_TOGETHER_CHANCE`, or else to anyone. So allies are often together, but not always, and they can meet others.
3. The last two tributes always meet.
4. Any event can get a hazard, or a mutt with `DAY_MUTTATION_CHANCE`. With 3 tributes or fewer left and `climax_only`, an alpha comes with `CLIMAX_MUTTATION_CHANCE`. The last two get either only with `FINALE_NPC_CHANCE`, because they should settle it between themselves.

---

### 4.3 Free-for-Alls ([`phases/free-for-all.ts`](../src/lib/engine/phases/free-for-all.ts))
When 3 or 4 tributes without any allies among them meet by day, **everybody fights**. It is a chain of duels (`resolve1v1Clash`): the loser is out, dead or wounded, and the winner can meet the next one. Once everybody has fought, those who still stand go on with `FREE_FOR_ALL_CONTINUE_CHANCE`. Whoever is killed takes the killer along with `FREE_FOR_ALL_MUTUAL_KILL_CHANCE`.
* 0 to 4 deaths, several killers, and a killer can be a victim too. `state_delta[victim].killerId` says who killed whom.

### 4.4 Fights with Bystanders ([`phases/group-fight.ts`](../src/lib/engine/phases/group-fight.ts))
In a day fight of 3 or 4 tributes with allies among them, and in a betrayal with witnesses, two tributes from **different sides** fight. The others react before the outcome is rolled (`BYSTANDER_REACTION_WEIGHTS`):

| Reaction | Who | Consequence |
| :--- | :--- | :--- |
| `helps` | partner of a fighter | The fighter's power × `BYSTANDER_HELP_MULTIPLIER`. If their side loses, the helper is hurt, but never killed. |
| `deserts` | partner of a fighter | Runs away and leaves the alliance (`leaveAlliance()`); a duo ends. |
| `stunned` | anyone | Too surprised to react. |
| `watches`, `escapes` | on nobody's side | None, apart from a little sanity. |

Allies never fight each other unless one betrays the others. At the Cornucopia and the Feast, `takeOpponent()` skips allies, and whoever has only allies left takes the item without a fight.

---

## 5. Combat Calculus & Lethality Curves

### 5.1 Base and Total Combat Power

Raw physical and mental combat potential is computed as:
$$\text{BasePower} = (\text{Survival} \times 0.6) + (\text{Sanity} \times 0.4)$$

Total Combat Power scales base power by equipment, biometrics, stances, and tactical conditions:
$$\text{TotalPower} = \text{BasePower} \times (1 + \text{WeaponBonus} + \text{ToolBonus}) \times \text{ConditionMult} \times \text{AmbushMult} \times \text{NumericalMult}$$

Where:
- **`ConditionMult`**:
  - `critically_injured`: $0.70$ (-30%)
  - `wounded`: $0.85$ (-15%)
  - `resolute`: $1.15$ (+15%)
  - `delirious` / `manic`: $0.85$ (-15%)
  - Others: $1.00$
- **`AmbushMult`**: $1.25$ (+25% surprise advantage)
- **`NumericalMult`**: $1.40$ (+40% advantage when outnumbering foes)

### 5.2 Win Probability (Bradley-Terry Exponent Curve)
Contests between Combatant $A$ and Combatant $B$ use a Bradley-Terry model with an exponent of $1.5$:

$$P(A \text{ wins}) = \frac{\text{Power}_A^{1.5}}{\text{Power}_A^{1.5} + \text{Power}_B^{1.5}}$$

This curve prevents absolute certainty while rewarding superior stats and weaponry:
* Equal power ($50$ vs $50$): $50.0\%$ win rate.
* Armed vs Unarmed ($75$ vs $45$): $\approx 68.3\%$ win rate for the armed tribute.
* Peak Career vs Starving Underdog ($110$ vs $25$): $\approx 90.2\%$ win rate.

### 5.3 Combat Lethality Calibration Table

The `combatLethality` setting alters damage multipliers, fatal strike chances, and standoff frequencies:

| Lethality Mode | Damage Multiplier | Base Fatal Probability | Standoff / Mercy Probability | Target Phase Casualty Rate |
| :--- | :---: | :---: | :---: | :--- |
| **`high_bloodbath`** | $1.35\times$ | $40\%$ | $10\%$ | 30%–50% roster eliminated in Bloodbath |
| **`balanced`** (Default) | $1.00\times$ | $20\%$ | $25\%$ | 15%–25% roster eliminated in Bloodbath |
| **`gritty_survival`** | $0.80\times$ | $8\%$ | $45\%$ | 5%–10% Bloodbath deaths; heavy injury rate |

**Fewer tributes, deadlier fights**: lethality does not depend on the day, but on how many are alive in the whole game (`ENDGAME_PRESSURE`). It applies to duels, free-for-alls, betrayals and night ambushes.

| Tributes left | Fatal probability | Standoff probability |
| :--- | :---: | :---: |
| 8 or fewer | $\times 1.15$ | $\times 0.8$ |
| 4 or fewer | $\times 1.4$ | $\times 0.5$ |
| 2 | $\times 1.9$ | $\times 0.2$ |

Between the last two (`FINALE_TRIBUTE_COUNT`), peace by day is rare (`FINALE_TRUCE_FACTOR`), nobody is killed in their sleep, and at night they mostly go looking for each other (`FINALE_NIGHT_DUEL_CHANCE`). Cataclysms and mutt attacks need at least `SPECIAL_EVENT_MIN_LIVING` tributes. In about 7% of the games the last two are still together for more than two phases.

Damage is mitigated by worn armor:
$$\text{DamageDealt} = \text{BaseDamage} \times \text{LethalityMultiplier} \times (1 - \text{ArmorMitigation})$$

---

## 6. Dynamic Items Lifecycle & Synthesizer

### 6.1 Item Categories & Rarity Tiers

Every item belongs to one of 5 categories and 4 rarity tiers:

| Item Tier | Weapon Bonus | Armor Mitigation | Tool Bonus | Medical Recovery | Sustenance Recovery |
| :--- | :---: | :---: | :---: | :---: | :---: |
| **`common`** | $+15\%$ | $15\%$ | $+10\%$ | $+20$ Sur, $+0$ San | $+15$ Sur, $+10$ San |
| **`uncommon`** | $+25\%$ | $25\%$ | $+15\%$ | $+35$ Sur, $+5$ San | $+20$ Sur, $+15$ San |
| **`rare`** | $+35\%$ | $35\%$ | $+25\%$ | $+50$ Sur, $+15$ San | $+30$ Sur, $+25$ San |
| **`legendary`** | $+50\%$ | $50\%$ | $+40\%$ | $+75$ Sur, $+25$ San | $+45$ Sur, $+35$ San |

### 6.2 Lifecycle State Machine

```mermaid
stateDiagram-v2
    [*] --> Contested: Spawned at Cornucopia / Feast / Wild
    Contested --> Claimed: Tribute Loots / Wins Clash
    Contested --> Stolen: Snatched & Fled without fight
    Contested --> Destroyed: Shattered / Snapped in Clash
    Contested --> Lost: Dropped in Chasm / River
    Claimed --> Consumed: Medical applied / Food eaten
    Claimed --> Dropped: Tribute Dies (Transferred or Lost)
```

1. **`claimItem`**: Adds `EngineItem` to tribute's `inventory` array.
2. **`stealItem`**: Transfers item from victim inventory to thief inventory.
3. **`destroyItem`**: Removes item from inventory and tracks in `state_delta.items_destroyed`.
4. **`dropInventoryOnDeath`**: Upon death, weapons/tools are either looted by the killer or lost in the arena.

### 6.3 Procedural Arena-Thematic Item Synthesizer
The engine extracts keywords from `arenaDescription` and `arenaName` to dynamically synthesize biome-appropriate loot (e.g. *Ice Climbing Pick* in Tundra, *Curare Blowgun* in Rainforest, *Rusted Rebar Spear* in Urban Ruins).

---

## 7. Alliances, Cohesion & Betrayal Lifecycle

### 7.1 The Dual Alliance Model

```
+------------------------------------------------------------------------------------+
| SETTING DYNAMIC      | FORMATION RULES                                             |
+------------------------------------------------------------------------------------+
| career_pack          | Districts 1, 2, and 4 form an immediate horn pack.          |
| dynamic_pacts        | District partners & compatible archetypes form starting duo.|
| lone_wolves          | Zero initial alliances; 100% individual free-for-all.       |
+------------------------------------------------------------------------------------+
```

* **Capacity Limits**:
  - Small matches ($\le 12$ tributes): Max alliance cap $= 3$
  - Medium matches ($13–23$ tributes): Max alliance cap $= 4$
  - Standard matches ($\ge 24$ tributes): Max alliance cap $= 5$

### 7.2 Interpersonal Affinity & Pack Cohesion

Affinity between tributes is scored on a scale from $-100$ to $+100$:
* **Same District Partner**: $+75$ affinity.
* **Fellow Career (Districts 1, 2, 4)**: $+60$ affinity.
* **Paranoid Tribute ($\text{Sanity} < 25$)**: $-40$ affinity.

Pack Cohesion ($0$ to $100$) determines alliance resilience:
$$\text{Cohesion} = 55 + \text{DistrictBonus}(+25) + \text{CareerBonus}(+20) + \frac{\text{AvgSanity} - 50}{2} - \text{ParanoiaPenalty}(-35)$$

### 7.3 Betrayal & Fracture Mechanics
Betrayal risks are evaluated when:
1. **Psychological Breakdown**: Any member's $\text{Sanity} < 25$.
2. **Cohesion Fracture**: Cohesion drops below $25$.
3. **Endgame Threshold**: Total alive tributes in arena $\le 4$.

When betrayal strikes:
* The backstabber gains a $+35\%$ ambush power bonus (`ALLIANCE_AMBUSH_POWER_BONUS = 1.35`).
* The alliance record in `public.game_alliances` is updated: `status = 'betrayed'`, `betrayed_by_tribute_id = killer_id`.
* The victim's status changes to `'dead'`, while the killer gains $+1$ kill count.

---

## 8. Phase Execution Pipeline & Strategies

```mermaid
stateDiagram-v2
    [*] --> Bloodbath: Day 0 (Cornucopia)
    Bloodbath --> Day: Day 1
    Day --> Night: Night 1
    Night --> Feast: Day X (Optional)
    Night --> Special: Cataclysm / Mutt Event
    Night --> Day: Day + 1
    Feast --> Night: Evening
    Special --> Night: Evening
    Day --> Victory: <= 1 Alive (or Duo Twist)
    Night --> Victory: <= 1 Alive (or Duo Twist)
```

### 8.1 The 5 Phase Strategies

| Phase Type | Code Resolver | Primary Focus & Distinct Mechanics |
| :--- | :--- | :--- |
| **`bloodbath`** | [`phases/bloodbath.ts`](../src/lib/engine/phases/bloodbath.ts) | Day 0 Cornucopia Horn clash. High casualty potential, contested top-tier weapons, Career sweeps vs. cowardly fleeing. |
| **`day`** | [`phases/day.ts`](../src/lib/engine/phases/day.ts) | Daylight exploration, foraging for food/water, duels, ambushes, sponsor drops descending from the Capitol. |
| **`night`** | [`phases/night.ts`](../src/lib/engine/phases/night.ts), [`phases/night-encounters.ts`](../src/lib/engine/phases/night-encounters.ts) | Betrayals in camp, then one event for each camp, each lone tribute and each pair of loners who cross paths. The last two fight awake. |
| **`feast`** | [`phases/feast.ts`](../src/lib/engine/phases/feast.ts) | Gamemaker invitation to Cornucopia with high-tier survival crates. Desperate, wounded tributes drawn into bloody clashes ($1.4\times$ damage). |
| **`special`** | [`phases/special.ts`](../src/lib/engine/phases/special.ts) | Capitol Gamemaker interventions: Tracker Jacker swarms, acid fog, wildfire rings, carnivorous wolf Mutts. |

**Stalemates**: after phase 40 (`STALEMATE_PHASE_ORDER`), every phase is a `cataclysm`, whatever the hazard settings say. Without it, the last allies can go on forever: they do not fight each other, and sponsors heal them faster than anything hurts them.

**Nights**: `createNight()` picks an event with the weights in `NIGHT_ENCOUNTER_WEIGHTS`, among those that are possible for the tributes. Each use makes a kind less likely for the rest of the night, and the dangers and hiding places (`ArenaNight`, from the arena profile) are drawn like cards, so that a night does not repeat itself.

| Who | Events |
| :--- | :--- |
| Alone | Night in the open (can kill), arena hazard (can kill, only with disasters on), hiding place, treating wounds, meal, bad dreams, finding or losing an item |
| Two loners (`NIGHT_PAIR_CHANCE`) | Ambush (can kill), theft, truce for one night, near miss |
| Camp | Keeping watch, talk, false alarm, treating the weakest ally, shared meal |

### 8.2 Victory Condition Evaluator
At the conclusion of every phase, `orchestrator.ts` evaluates the remaining alive tributes:
**Someone always survives**: a phase that leaves nobody alive is rolled again with another seed (`advanceGamePhase`), unless the rule is `no_victors`.

1. **Sole Victor**: Exactly 1 tribute alive $\to$ `winner_ids = [victor.id]`, `status = 'finished'`, placement = 1.
2. **No Victors** (`no_victors` only): the game goes on with one tribute left, with a `cataclysm` in each phase until they die. 0 tributes alive $\to$ `winner_ids = []`, `status = 'finished'`, placements assigned by phase fall order.
3. **District Duo Twist**: If `settings.victoryCondition === "district_duo_twist"` and exactly 2 tributes remain from the same district $\to$ both are declared joint Victors.

---

## 9. Database Persistence & RLS Adapters

All database operations are mediated by [`src/lib/engine/adapters.ts`](../src/lib/engine/adapters.ts):

### 9.1 Mapping Contracts
* **`dbTributeToEngine`**: Maps Supabase row `Tables<"tributes">` to `EngineTribute`. Safely parses JSONB `stats` and `inventory`.
* **`engineTributeToDbUpdate`**: Maps updated `EngineTribute` into strict database update payloads (`status`, `stats`, `inventory`, `kill_count`, `placement`, `death_phase_id`).
* **`enginePhaseResultToDbInserts`**: Transforms `EnginePhaseResult` into bulk inserts for `game_phases` and `game_phase_events`.

### 9.2 One Event per Tribute (Phase Invariant)
Every living tribute is in **exactly one** event of each phase: never none, never two. `advanceGamePhase` checks this with `assertOneEventPerTribute` right after the resolver runs, and throws before anything is saved.

* **Bloodbath**: a career tribute who hunts at the edge (`BLOODBATH_CAREER_SWEEP_CHANCE`) does not fight at the horn.
* **Sponsor gifts**: a gift joins the event the tribute already has that day (`thematicContext.sponsorGift`). A quiet rest becomes a `sponsor` event.

---

## 10. AI Storyteller Serialization (`src/lib/ai.ts`)

The engine outputs structured events that serialize directly into the `NarrativeRequest` schema:

```json
{
  "simulation_title": "The 74th Annual Hunger Games",
  "arena_name": "The Floor is Lava Caldera",
  "arena_lore": "Basalt pillars, sulfur geysers, and narrowing bridges.",
  "narrative_voice": "novel_cinematic",
  "event_category": "combat",
  "outcome_type": "death",
  "participants": [
    {
      "id": "c1f7289b-98b1-4f16-8bb0-2e02a0a2f701",
      "name": "Larry the Evil Cat",
      "district": 13,
      "personality": "Chaotic predator",
      "physical_aspect": "Black fur, yellow eyes",
      "survival": 82.5,
      "physical_tag": "unscathed",
      "sanity": 65.0,
      "mental_tag": "composed",
      "inventory": [{ "name": "Obsidian Claws", "tier": "rare" }],
      "role": "killer"
    },
    {
      "id": "d2f8390c-09c2-4a27-9cc1-3f13b1b3f802",
      "name": "Sentient Plastic Chair",
      "district": 13,
      "personality": "Stoic",
      "physical_aspect": "White plastic lawn chair",
      "survival": 80.0,
      "physical_tag": "unscathed",
      "sanity": 100.0,
      "mental_tag": "resolute",
      "inventory": [],
      "role": "victim"
    }
  ],
  "state_delta": {
    "fatalities": ["d2f8390c-09c2-4a27-9cc1-3f13b1b3f802"],
    "health_changes": { "c1f7289b-98b1-4f16-8bb0-2e02a0a2f701": -5.0, "d2f8390c-09c2-4a27-9cc1-3f13b1b3f802": -80.0 },
    "sanity_changes": { "c1f7289b-98b1-4f16-8bb0-2e02a0a2f701": 5.0 },
    "narrative_notes": "Larry the Evil Cat dealt a fatal strike to Sentient Plastic Chair."
  }
}
```

Participants are described **as they were when the event began**: resolvers save that in `state_delta[id].before` with `withStateBefore()`. The `tributes` row only holds the state at the end of the latest phase, so never describe an event from it. `narrative_notes` starts with `thematicContext.outcomeSummary`, which says who won and how.

`addStakes()` marks the events that decide the game (`thematicContext.stakes`): those between the last two, and the death that ends it. The prompt then asks for a text with that weight.

**The fallen are not an event.** The arena shows them on a view of their own between a night and the next morning, built from the saved phases (`src/lib/arena/phase-navigation.ts`). It needs no text from the AI.

### Behavior Tags ([`behaviors.ts`](../src/lib/engine/behaviors.ts))
Every participant of every event gets one random tag that says how they acted, such as "froze, too surprised to react". Without them, events of the same kind read the same.
* The catalog is grouped by the **part** a tribute played (`killer`, `killed`, `winner`, `threatSurvivor`, `finder`, `camp`, …). `assignBehaviors()` runs in `advanceGamePhase` after the outcome is known, reads the part from it and picks the tag, least used first within a phase.
* Tags add color and never change an outcome. Only the bystander reactions of §4.4 do; their resolvers pick the tag themselves with `pickBehavior()`.
* `when` limits a tag to tributes it fits (armed, weak, shaken, …). `pace` keeps "sudden" and "long" tags out of the same event.
* `notIn` leaves a tag out where it would be an anticlimax. `getMoment()` tells these moments apart: `finale` (the event has stakes), `arenaEvent` (cataclysm or mutt attack on the whole arena), `endgame` (`ENDGAME_TRIBUTE_COUNT` tributes or fewer) and `ordinary`.
* A text completes "<name> …" and must fit **every** event of its part, so it never says who won, died or got an item.
* Saved as `state_delta[id].behavior`, for example `stunned.froze`. The prompt shows the text and asks the model to name every participant.

### Participant Role Mapping
Roles are computed procedurally via `computeParticipantRole`:
* `victim`: Tribute in `event.victimIds`, also when they killed someone first. `killedBy` in the prompt data says who killed whom.
* `killer`: Any other tribute in `event.killerIds`.
* `fighter`: Anyone else with a `fightResult`, or both sides of a theft or near miss.
* `witness`: Someone who was present but did not fight, or `ally` when they helped a fighter.
* `scavenger`: Solo or duo in `forage` category.
* `ally`: Participants in `social` category.
* `solo`: Unpaired tribute in solo encounter.
* No role: groups that face a mutt or a hazard.

---

## 11. Zero Database Residue & Testing Benchmark

When executing simulation tests or database benchmarks against Supabase DEV, all tests must implement the **Zero Residue Protocol**:

```typescript
let testGameId: string | null = null;
try {
  // 1. Create match in games table
  // 2. Insert canonical benchmark roster (26 tributes across 13 districts)
  // 3. Execute simulation phase(s)
  // 4. Assert 15/15 invariants
} finally {
  if (testGameId) {
    // Unconditional cascade deletion of all child records
    await supabase.from("games").delete().eq("id", testGameId);
  }
}
```

### Canonical Benchmark Match Roster
* **Arena**: `"The Floor is Lava Caldera"` (Volcanic custom arena).
* **Roster**: **26 Tributes** (24 Canon 74th Hunger Games tributes + District 13 custom entries: `'Larry the Evil Cat'` [predator] and `'Sentient Plastic Chair'` [stoic monobloc]).
* **Default Settings**: Bloodbath enabled, balanced combat lethality, dynamic pacts, cinematic pacing.
