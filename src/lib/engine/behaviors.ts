/**
 * Behavior tags: how each tribute acted in an event, for example "froze, too surprised to react".
 * The engine picks them at random, and the storyteller gets the text. Without them, events of the same kind read the same.
 *
 * Most tags only add color. The ones for bystanders of a fight also have consequences, see `phases/group-fight.ts`.
 * A text completes "<name> ...". It must fit every event of its part, so it never says who won, died or got an item.
 */

import { areTributesAllied } from "./alliances";
import { ENDGAME_TRIBUTE_COUNT } from "./constants";
import { countLivingBefore } from "./event-context";
import { normalizeItems } from "./items/buffs";
import type { PRNG } from "./prng";
import type { EngineAlliance, EngineEventOutcome, EngineTribute, PhaseType } from "./types";

interface BehaviorScene {
  /** As they were before the event. */
  tribute: EngineTribute;
  isMutt: boolean;
  hasCompanion: boolean;
  /** Someone else who took part and lived. */
  hasSurvivingCompanion: boolean;
  hasLostItem: boolean;
  hasKilled: boolean;
  /** They grabbed the item at the Cornucopia in front of others, instead of searching for it. */
  isContested: boolean;
}

/**
 * How much an event matters for the whole game.
 * "finale": the event has stakes, so it is between the last two or ends the game. "arenaEvent": the Gamemakers strike everyone at once.
 */
type Moment = "finale" | "endgame" | "arenaEvent" | "ordinary";

interface Behavior {
  text: string;
  /** The tag is only possible when this holds. */
  when?: (scene: BehaviorScene) => boolean;
  /** Tags of different pace never meet in one event, because a fight is not both sudden and long. */
  pace?: "sudden" | "long";
  /** Moments in which the tag would be an anticlimax. */
  notIn?: readonly Moment[];
}

/** For tags that are too casual for any moment that matters. */
const CLIMAX: readonly Moment[] = ["endgame", "arenaEvent", "finale"];
/** For tags that only the last fight of a game cannot bear. */
const FINALE: readonly Moment[] = ["finale"];

const isShaken = ({ tribute }: BehaviorScene) => tribute.biometrics.sanity < 55;
const isWeak = ({ tribute }: BehaviorScene) => tribute.biometrics.survival < 50;
const hasPack = ({ tribute }: BehaviorScene) => tribute.inventory.length > 0;
const isArmed = ({ tribute }: BehaviorScene) => normalizeItems(tribute.inventory).some((item) => item.category === "weapon");
const isMutt = (scene: BehaviorScene) => scene.isMutt;
const hasCompanion = (scene: BehaviorScene) => scene.hasCompanion;
const isSearching = (scene: BehaviorScene) => !scene.isContested;
const hasLostItem = (scene: BehaviorScene) => scene.hasLostItem;
const hasSurvivingCompanion = (scene: BehaviorScene) => scene.hasSurvivingCompanion;

/** Grouped by the part a tribute plays in an event. */
const BEHAVIORS = {
  // ---- Fights
  killer: {
    cold: { text: "acted without a trace of emotion" },
    rage: { text: "attacked in blind rage" },
    panic: { text: "struck in sheer panic, hardly aware of it", when: isShaken },
    hesitated: { text: "hesitated for a heartbeat before the final blow" },
    regret: { text: "regretted it the moment it was over" },
    silent: { text: "did not make a sound from start to finish" },
    desperate: { text: "fought like someone with nothing left to lose", when: isWeak, pace: "long" },
    patient: { text: "waited for one mistake and used it", pace: "long" },
    quick: { text: "ended it before anyone could take a second breath", pace: "sudden" },
    exhausted: { text: "won only after a long, exhausting struggle", pace: "long" },
    trembling: { text: "could not stop their hands from trembling afterwards" },
    apology: { text: "whispered an apology" },
    cameras: { text: "looked straight into a hidden camera afterwards" },
    lookedAway: { text: "looked away at the last moment", notIn: CLIMAX },
    respect: { text: "stayed for a moment beside the body before leaving" },
    vow: { text: "swore under their breath that this would not be for nothing" },
  },
  killed: {
    defiant: { text: "fought back until the very end", pace: "long" },
    tooLate: { text: "tried to run, but too late" },
    begged: { text: "begged for mercy", when: isShaken },
    curse: { text: "used their last words to curse the Capitol" },
    quiet: { text: "kept their eyes open and said nothing" },
    calledOut: { text: "called out for someone who was not there" },
    reached: { text: "reached for their weapon one moment too late", when: (scene) => isArmed(scene) && !scene.hasKilled, pace: "sudden" },
    laughed: { text: "laughed in the face of their killer" },
    message: { text: "asked for a message to be sent home" },
    stumbled: { text: "stumbled at the worst possible moment", notIn: FINALE },
    proud: { text: "refused to beg" },
    disbelief: { text: "looked down in disbelief, as if it had happened to someone else", pace: "sudden" },
    tired: { text: "was too worn out to keep their guard up", when: isWeak, notIn: FINALE },
  },
  killedAsleep: {
    eyes: { text: "opened their eyes for only a moment" },
    unknown: { text: "never knew who it was", notIn: FINALE },
    smile: { text: "had been smiling in their sleep", notIn: CLIMAX },
    pack: { text: "still had one arm around their pack", when: hasPack, notIn: CLIMAX },
    murmur: { text: "had murmured a name in their sleep" },
    promise: { text: "had meant to stay awake that night", notIn: CLIMAX },
    firstSleep: { text: "had not slept so deeply in days", notIn: CLIMAX },
    hand: { text: "lifted a hand, but it was too late" },
  },
  winner: {
    mercy: { text: "could have finished it, but held back", notIn: CLIMAX },
    chased: { text: "gave chase for a while and then let it go", notIn: CLIMAX },
    surprised: { text: "was surprised by their own strength", notIn: CLIMAX },
    threat: { text: "shouted a threat never to come back", notIn: FINALE },
    breathless: { text: "was left gasping for breath", pace: "long" },
    precise: { text: "needed only one well-placed strike", pace: "sudden" },
    wild: { text: "swung wildly until something connected" },
    taunt: { text: "taunted the other one the whole time", notIn: CLIMAX },
    grim: { text: "took no joy in it" },
    clever: { text: "used the surroundings to gain the upper hand" },
    careful: { text: "kept their distance and struck only when it was safe", pace: "long", notIn: FINALE },
    shaking: { text: "sat down shaking as soon as it was over", when: isShaken },
  },
  loser: {
    noLookBack: { text: "stumbled away without looking back" },
    wildSwing: { text: "covered their retreat with one last wild swing" },
    revenge: { text: "swore revenge" },
    offBalance: { text: "lost their balance at the worst moment", notIn: FINALE },
    bitBack: { text: "bit back a scream" },
    ranFar: { text: "ran until their legs gave out" },
    talk: { text: "tried to talk their way out of it first", pace: "long", notIn: CLIMAX },
    facing: { text: "never turned their back on the enemy, even while backing away" },
    underestimated: { text: "had underestimated the other one", notIn: CLIMAX },
    caughtOff: { text: "was caught off guard", pace: "sudden", notIn: FINALE },
    crawled: { text: "crawled the last stretch to safety", when: isWeak },
    pride: { text: "was hurt more in their pride than in their body", notIn: CLIMAX },
  },
  standoff: {
    guard: { text: "never lowered their guard" },
    steps: { text: "measured every step between them" },
    recognised: { text: "saw something of themselves in the other one" },
    waited: { text: "waited for the other one to move first" },
    slow: { text: "backed away one slow step at a time" },
    relieved: { text: "was secretly relieved", notIn: CLIMAX },
    breath: { text: "held their breath the whole time" },
    calm: { text: "looked calmer than they felt" },
    grip: { text: "gripped their weapon until their knuckles hurt", when: isArmed },
    unarmed: { text: "had nothing to fight with and hoped that it did not show", when: (scene) => !isArmed(scene) },
    later: { text: "decided to settle this another day", notIn: CLIMAX },
  },

  // ---- Bystanders of a fight, with consequences
  helps: {
    flank: { text: "attacked the enemy from the other side to help their partner" },
    warned: { text: "shouted warnings to their partner" },
    heldBack: { text: "tried to hold the enemy back" },
    threw: { text: "threw whatever was at hand at the enemy" },
    shoulder: { text: "stood shoulder to shoulder with their partner" },
    drag: { text: "tried to drag their partner out of the fight" },
    distracted: { text: "did everything to distract the enemy" },
    tackled: { text: "tackled the enemy without a second thought" },
    between: { text: "stepped between their partner and the enemy" },
  },
  deserts: {
    firstBlow: { text: "ran as soon as the first blow fell" },
    slipped: { text: "slipped away while nobody was looking" },
    lookedBack: { text: "hesitated, looked back once and ran" },
    shouted: { text: "shouted that it was everyone for themselves, and ran" },
    panic: { text: "ran off in blind panic", when: isShaken },
    ownLife: { text: "chose their own life over their partner" },
    backedAway: { text: "backed away in silence and disappeared" },
    excuse: { text: "shouted something about getting help and never came back" },
  },
  stunned: {
    froze: { text: "froze, too surprised to react" },
    confused: { text: "did not understand what was happening until it was over" },
    couldNotMove: { text: "wanted to step in, but could not move" },
    openMouth: { text: "stood there with their mouth open" },
    tooLate: { text: "reacted only when it was already over" },
    stared: { text: "stared in shock" },
    tooFar: { text: "was a few steps too far away to do anything" },
    voice: { text: "tried to shout, but no sound came out" },
  },
  watches: {
    hidden: { text: "watched from a hiding place" },
    waited: { text: "kept out of it and waited for a winner" },
    studied: { text: "studied how both of them fought" },
    hoped: { text: "hoped that they would finish each other off" },
    ready: { text: "was ready to strike, but never did" },
    fingers: { text: "watched through their fingers", when: isShaken },
    bet: { text: "guessed under their breath who would win" },
    unmoved: { text: "watched without any sign of feeling" },
  },
  escapes: {
    unseen: { text: "used the fight to get away unseen" },
    before: { text: "ran before anyone could turn on them" },
    crawled: { text: "crawled away behind cover" },
    noLookBack: { text: "left without looking back" },
    zigzag: { text: "ran in a zigzag, expecting an attack from behind" },
  },

  // ---- Mutts and hazards
  threatSurvivor: {
    justInTime: { text: "noticed the danger just in time" },
    froze: { text: "froze until the last moment" },
    through: { text: "ran straight through the worst of it" },
    arms: { text: "covered their head with their arms and hoped" },
    laughed: { text: "laughed out loud once it was over", notIn: CLIMAX },
    counted: { text: "counted to three and jumped", notIn: CLIMAX },
    shaking: { text: "was still shaking long afterwards", when: isShaken },
    clearHead: { text: "kept a clear head" },
    instinct: { text: "followed their instinct instead of thinking" },
    shield: { text: "used their pack as a shield", when: hasPack },
    pulled: { text: "pulled someone else out of the way", when: hasSurvivingCompanion },
    directions: { text: "shouted directions to the others", when: hasCompanion },
    selfish: { text: "thought only of themselves", when: hasCompanion },
    lure: { text: "tried to lure it away with noise", when: isMutt },
    faceToFace: { text: "stared right into its eyes", when: isMutt },
    curse: { text: "cursed the Gamemakers at the top of their voice" },
  },
  threatVictim: {
    froze: { text: "froze at the worst moment" },
    wrongWay: { text: "ran the wrong way", notIn: FINALE },
    pack: { text: "went back for their pack", when: hasPack, notIn: CLIMAX },
    sacrifice: { text: "pushed someone else to safety first", when: hasSurvivingCompanion },
    tripped: { text: "tripped within reach of safety", notIn: FINALE },
    fought: { text: "fought it until the very end", when: isMutt },
    unaware: { text: "never saw it coming", notIn: FINALE },
    run: { text: "shouted at the others to run", when: hasCompanion },
    weak: { text: "was already too weak to get away", when: isWeak },
    accepted: { text: "stood still, as if they had accepted it" },
    hand: { text: "reached for a hand that was not there" },
    wrongSpot: { text: "trusted the wrong spot to be safe", notIn: FINALE },
  },
  hardshipSurvivor: {
    talked: { text: "talked to themselves to keep going" },
    stubborn: { text: "refused to give up" },
    home: { text: "thought of home to get through it" },
    curse: { text: "cursed the Gamemakers" },
    lip: { text: "bit their lip so as not to cry out" },
    almost: { text: "thought about giving up, but did not", notIn: FINALE },
    lesson: { text: "promised themselves to be more careful", notIn: CLIMAX },
    cameras: { text: "hid their pain from the cameras" },
    names: { text: "recited the names of the people they loved" },
    bitter: { text: "laughed bitterly at their own bad luck", notIn: CLIMAX },
    tears: { text: "cried without making a sound", when: isShaken },
    angry: { text: "turned all their fear into anger" },
  },
  hardshipVictim: {
    name: { text: "called out a name before the end" },
    noStrength: { text: "had no strength left to call for help" },
    smiled: { text: "smiled, as if remembering something" },
    crawled: { text: "tried to crawl on for as long as possible" },
    curse: { text: "cursed the Capitol with their last breath" },
    song: { text: "whispered a song from home" },
    alone: { text: "asked not to be left alone, though nobody was there" },
    stubborn: { text: "insisted to the last that they were fine", notIn: FINALE },
    peace: { text: "looked almost at peace" },
    fear: { text: "was more afraid of being forgotten than of dying" },
  },

  // ---- Finding, stealing, running
  finder: {
    traps: { text: "checked every step for traps", when: isSearching },
    shoulder: { text: "looked over their shoulder again and again" },
    hunch: { text: "followed nothing but a hunch", when: isSearching },
    fast: { text: "worked fast and took no risks" },
    nearlyMissed: { text: "nearly walked right past it", when: isSearching, notIn: CLIMAX },
    luck: { text: "could not believe their luck", notIn: CLIMAX },
    hidIt: { text: "hid the find at once", notIn: FINALE },
    muttering: { text: "muttered plans to themselves", when: isShaken },
    tracks: { text: "covered their tracks" },
    shakyHands: { text: "grabbed it with shaking hands" },
    natural: { text: "moved like someone who had done this all their life", notIn: CLIMAX },
    disappointed: { text: "had hoped for something better", notIn: CLIMAX },
  },
  thief: {
    breath: { text: "held their breath the whole time" },
    watched: { text: "had been watching the place for hours" },
    guilty: { text: "felt a little guilty" },
    swapped: { text: "left a worthless stone in its place", notIn: CLIMAX },
    grinned: { text: "grinned all the way back", notIn: CLIMAX },
    almost: { text: "almost stepped on a hand", notIn: CLIMAX },
    need: { text: "told themselves that they needed it more" },
  },
  robbed: {
    blamed: { text: "blamed themselves for sleeping so deeply" },
    swore: { text: "swore to find the thief" },
    twice: { text: "searched everything twice", notIn: CLIMAX },
    laughed: { text: "laughed about it, but not for long", notIn: CLIMAX },
    stared: { text: "stared at the empty spot for a long time" },
    wrongSuspect: { text: "suspected the wrong person", notIn: CLIMAX },
  },
  caughtThief: {
    excuse: { text: "mumbled an excuse while running", notIn: CLIMAX },
    fast: { text: "ran faster than ever before" },
    noLookBack: { text: "did not dare to look back" },
    tripped: { text: "tripped over their own feet on the way out", notIn: CLIMAX },
    laughed: { text: "could not help laughing once they were safe", notIn: CLIMAX },
  },
  wokenUp: {
    feet: { text: "was on their feet at once" },
    threw: { text: "threw the nearest thing after the thief and missed", notIn: CLIMAX },
    awake: { text: "stayed awake for the rest of the night" },
    face: { text: "memorised the face of the thief" },
    threats: { text: "shouted threats into the dark" },
    shaking: { text: "needed a long time to calm down", when: isShaken },
  },
  runner: {
    tripped: { text: "tripped twice and got up again", notIn: CLIMAX },
    comeBack: { text: "swore to come back for it", when: hasLostItem },
    quiet: { text: "hid until everything was quiet again" },
    scream: { text: "held back a scream" },
    ears: { text: "heard nothing but their own heartbeat" },
    lungs: { text: "ran until their lungs burned" },
    alone: { text: "did not stop to catch their breath" },
    unknown: { text: "never found out what it was", when: hasLostItem },
    life: { text: "told themselves that no item was worth dying for" },
  },

  // ---- Quiet moments
  alone: {
    hummed: { text: "hummed a song from home", notIn: CLIMAX },
    imaginary: { text: "talked to someone who was not there", when: isShaken },
    mistakes: { text: "went over every mistake they had made so far" },
    weapon: { text: "kept their weapon within reach", when: isArmed },
    screens: { text: "wondered who was watching them on the screens" },
    marks: { text: "scratched a mark for every day they had survived", notIn: FINALE },
    dead: { text: "whispered the names of the dead" },
    braveFace: { text: "practised a brave face for the cameras", notIn: CLIMAX },
    meal: { text: "thought about a warm meal at home", notIn: CLIMAX },
    plan: { text: "planned the next day in detail" },
    win: { text: "made up their mind to win" },
    missed: { text: "missed someone badly" },
  },
  camp: {
    talker: { text: "did most of the talking", notIn: CLIMAX },
    silent: { text: "hardly said a word" },
    joke: { text: "told a joke that made somebody smile", notIn: CLIMAX },
    weapon: { text: "kept a hand on their weapon", when: isArmed },
    caring: { text: "looked after the others", notIn: FINALE },
    suspicious: { text: "watched the others more closely than they noticed", when: isShaken },
    memory: { text: "shared a memory of home", notIn: FINALE },
    planner: { text: "made a plan for all of them", notIn: FINALE },
    pretended: { text: "pretended to be braver than they were" },
    lookout: { text: "kept an eye on every approach", notIn: FINALE },
    doubt: { text: "wondered how long this could last" },
    secret: { text: "kept a bad feeling to themselves" },
    grateful: { text: "was grateful not to be alone", notIn: FINALE },
    argued: { text: "disagreed about everything, but stayed", notIn: CLIMAX },
  },
  parting: {
    silent: { text: "packed up without a word" },
    luck: { text: "wished the others luck and meant it" },
    warned: { text: "warned the others not to follow" },
    lookedBack: { text: "looked back once" },
    relieved: { text: "was relieved that it was over" },
    hurt: { text: "was more hurt than they let on" },
    slammed: { text: "kicked dirt over the fire on the way out" },
    handshake: { text: "offered a handshake at the end" },
    blamed: { text: "blamed the others for everything" },
  },
  stranger: {
    back: { text: "never turned their back" },
    nod: { text: "nodded once and said nothing" },
    hands: { text: "kept their hands where they could be seen" },
    face: { text: "memorised the face of the other one" },
    mistake: { text: "wondered whether it was a mistake to trust anyone" },
    tempted: { text: "was tempted to attack, and did not" },
    ready: { text: "kept their weapon low, but ready", when: isArmed },
    lessLonely: { text: "felt less alone for a moment", notIn: FINALE },
    fewWords: { text: "said as little as possible", notIn: CLIMAX },
    run: { text: "was ready to run at any moment" },
  },
  pact: {
    hand: { text: "held out a hand first" },
    promise: { text: "asked for a promise in return" },
    wanted: { text: "had hoped for this for a while", notIn: FINALE },
    secret: { text: "agreed, but kept one secret back" },
    family: { text: "swore on their family" },
    noSmile: { text: "agreed without a smile" },
    eager: { text: "said yes before the question was finished", notIn: CLIMAX },
    rules: { text: "laid down the rules of the deal" },
    trust: { text: "needed a moment to trust it" },
    tears: { text: "was close to tears with relief", when: isShaken },
  },
} as const satisfies Record<string, Record<string, Behavior>>;

export type BehaviorPart = keyof typeof BEHAVIORS;
/** `part.name`, for example "stunned.froze". Saved with the event. */
export type BehaviorTag = `${BehaviorPart}.${string}`;

function findBehavior(tag: string): Behavior | undefined {
  const [part, name] = tag.split(".");
  const behaviors: Record<string, Record<string, Behavior>> = BEHAVIORS;
  return behaviors[part]?.[name];
}

/** The text for the storyteller. Undefined when a saved tag is no longer in the catalog. */
export function getBehaviorText(tag: string): string | undefined {
  return findBehavior(tag)?.text;
}

export function getBehaviorPart(tag: BehaviorTag): BehaviorPart {
  return tag.split(".")[0] as BehaviorPart; // guaranteed by the type of the tag
}

/** The part a tribute played, read from the outcome of the event. */
function findPart(event: EngineEventOutcome, tributeId: string, alliances: Map<string, EngineAlliance>): BehaviorPart {
  const { eventCategory, outcomeType, tributeIds, killerIds, victimIds, stateDeltas, thematicContext } = event;
  const delta = stateDeltas[tributeId];
  const isDead = victimIds?.includes(tributeId) ?? false;

  if (eventCategory === "mutt" || eventCategory === "hazard") {
    if (thematicContext?.npcName || thematicContext?.hazardName) return isDead ? "threatVictim" : "threatSurvivor";
    return isDead ? "hardshipVictim" : "hardshipSurvivor";
  }
  if (isDead) return delta?.wasAsleep ? "killedAsleep" : "killed";
  if (killerIds?.includes(tributeId)) return "killer";
  if (delta?.fightResult) return ({ won: "winner", lost: "loser", draw: "standoff" } as const)[delta.fightResult];

  if (eventCategory === "combat") {
    const isFirst = tributeIds[0] === tributeId;
    if (outcomeType === "loot") return isFirst ? "thief" : "robbed";
    if (outcomeType === "flee") return isFirst ? "caughtThief" : "wokenUp";
    return "standoff";
  }
  if (eventCategory === "forage") return outcomeType === "loot" ? "finder" : "hardshipSurvivor";
  if (outcomeType === "alliance") return "pact";
  if (outcomeType === "flee") return "runner";
  if (tributeIds.length === 1) return "alone";
  return tributeIds.some((id) => areTributesAllied(alliances, tributeId, id)) ? "camp" : "stranger";
}

function getMoment(event: EngineEventOutcome, livingBefore: number, phaseType: PhaseType): Moment {
  if (event.thematicContext?.stakes) return "finale";
  if (phaseType === "cataclysm" || phaseType === "npc_overload" || phaseType === "arena_event") return "arenaEvent";
  return livingBefore <= ENDGAME_TRIBUTE_COUNT ? "endgame" : "ordinary";
}

/** Gives a behavior tag to everyone in the events of a phase. Tags that a resolver has already set are kept. */
export function assignBehaviors(
  events: EngineEventOutcome[],
  context: { tributesBefore: Map<string, EngineTribute>; alliances: Map<string, EngineAlliance>; phaseType: PhaseType; prng: PRNG }
): EngineEventOutcome[] {
  const { tributesBefore, alliances, phaseType, prng } = context;
  const timesUsed = new Map<string, number>();
  const markUsed = (tag: string) => timesUsed.set(tag, (timesUsed.get(tag) ?? 0) + 1);

  const livingAtStart = Array.from(tributesBefore.values()).filter(({ status }) => status === "alive").length;
  const livingBefore = countLivingBefore(events, livingAtStart);

  return events.map((event, eventIndex) => {
    const moment = getMoment(event, livingBefore[eventIndex], phaseType);
    const stateDeltas = { ...event.stateDeltas };
    const usedHere: Behavior[] = [];
    let pace: Behavior["pace"] = Object.values(stateDeltas).some(({ wasAsleep }) => wasAsleep) ? "sudden" : undefined;
    for (const { behavior } of Object.values(stateDeltas)) {
      const known = behavior && findBehavior(behavior);
      if (!known) continue;
      usedHere.push(known);
      markUsed(behavior);
    }

    for (const id of event.tributeIds) {
      const tribute = tributesBefore.get(id);
      if (!tribute || !stateDeltas[id] || stateDeltas[id].behavior) continue;

      const scene: BehaviorScene = {
        tribute,
        isMutt: event.eventCategory === "mutt",
        hasCompanion: event.tributeIds.length > 1,
        hasSurvivingCompanion: event.tributeIds.some((other) => other !== id && !event.victimIds?.includes(other)),
        hasLostItem: (stateDeltas[id].itemsLost?.length ?? 0) > 0,
        hasKilled: event.killerIds?.includes(id) ?? false,
        isContested: event.thematicContext?.itemContested !== undefined,
      };
      const part = findPart(event, id, alliances);
      const candidates = Object.entries<Behavior>(BEHAVIORS[part]).filter(
        ([, behavior]) =>
          !usedHere.includes(behavior) &&
          !behavior.notIn?.includes(moment) &&
          (behavior.when?.(scene) ?? true) &&
          (!behavior.pace || !pace || behavior.pace === pace)
      );
      if (candidates.length === 0) continue;

      // The least used ones first, so that a phase repeats a tag only when it has run out of others.
      const uses = candidates.map(([name]) => timesUsed.get(`${part}.${name}`) ?? 0);
      const leastUses = Math.min(...uses);
      const [name, behavior] = prng.pickOne(candidates.filter((_, index) => uses[index] === leastUses));
      const tag: BehaviorTag = `${part}.${name}`;
      stateDeltas[id] = { ...stateDeltas[id], behavior: tag };
      usedHere.push(behavior);
      pace ??= behavior.pace;
      markUsed(tag);
    }

    return { ...event, stateDeltas };
  });
}

/** Picks a tag for someone whose part the resolver has decided. */
export function pickBehavior(
  part: "helps" | "deserts" | "stunned" | "watches" | "escapes" | "parting",
  tribute: EngineTribute,
  usedTags: readonly BehaviorTag[],
  prng: PRNG
): BehaviorTag {
  const scene: BehaviorScene = { tribute, isMutt: false, hasCompanion: true, hasSurvivingCompanion: true, hasLostItem: false, hasKilled: false, isContested: false };
  const tags = Object.entries<Behavior>(BEHAVIORS[part])
    .filter(([, behavior]) => behavior.when?.(scene) ?? true)
    .map(([name]): BehaviorTag => `${part}.${name}`)
    .filter((tag) => !usedTags.includes(tag));
  return prng.pickOne(tags); // each of these parts has more tags without a condition than an event has tributes
}
