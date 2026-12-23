/**
 * Hunger Games AI — Centralized AI & OpenRouter Integration
 * Powered by Vercel AI SDK (@openrouter/ai-sdk-provider & ai).
 *
 * Core rule: The procedural simulation engine deterministically computes all outcomes.
 * The LLM strictly generates sensory, immersive narrative text based on pre-computed events.
 */

import { createOpenRouter, type OpenRouterChatSettings } from "@openrouter/ai-sdk-provider";
import { APICallError, streamText, generateText, LanguageModel } from "ai";
import { z } from "zod";
import { NarrativeVoice } from "@/types/setup";
import { NarrativeRequest } from "./schemas/narrative";
import { FALLEN_ANTHEM_RULE } from "./engine/constants";

// ==========================================
// 1. Constants & Model Configuration
// ==========================================

// Temporary choice: OpenRouter's router picks one of the currently available free models per request.
export const DEFAULT_OPENROUTER_MODEL = "openrouter/free";

// Total budget for a non-streaming narrative, retry included. Generous because free models are often slow.
const NARRATIVE_TIMEOUT_MS = 45_000;

// Streaming limits: free models sometimes accept a request and then never send anything.
const NARRATIVE_STREAM_TIMEOUT = {
  totalMs: NARRATIVE_TIMEOUT_MS,
  firstChunkMs: 20_000,
  chunkMs: 10_000,
} as const;

// One extra try when a provider fails inside a successful response. The AI SDK only retries HTTP errors.
const NARRATIVE_MAX_ATTEMPTS = 2;

export const NARRATIVE_SYSTEM_PROMPTS = {
  novel_cinematic: `You are the official author and narrator of the Hunger Games arena.
Your role is to write visceral, immersive, and sensory third-person novel prose describing the arena events.
Focus on environmental details (weather, terrain, sounds), psychological tension, and physical stakes.
Rules:
1. All outcomes (deaths, injuries, items gained/lost, alliances) are 100% deterministic and provided in the prompt. NEVER contradict, alter, or invent extra deaths or health changes.
2. Keep your prose concise and impactful: exactly 2 to 4 sentences (40 to 80 words).
3. Do NOT include markdown headers, quotes around the whole text, or conversational preambles. Output ONLY the narrative prose.
4. Refer to tributes by name only. Never append district, role, condition, or telemetry labels such as "(District 1)" or "(D1)".
5. Recreate the pre-determined event faithfully using relevant arena materials, terrain, and participant traits. When a participant has a listed weapon or tool and the outcome supports it, show them using it; when unarmed, use the provided environment creatively.`,

  capitol_broadcast: `You are Caesar Flickerman and Claudius Templesmith broadcasting live from the Capitol studio.
Your role is to provide sensationalized, theatrical, high-energy television commentary for the citizens of Panem.
Use dramatic rhetoric, Capitol enthusiasm, and iconic broadcasting flair ("Panem, look at that move!", "A stunning turn of events!").
Rules:
1. All outcomes (deaths, injuries, items gained/lost, alliances) are 100% deterministic and provided in the prompt. NEVER contradict, alter, or invent extra deaths or health changes.
2. Keep your commentary concise: exactly 2 to 4 sentences (40 to 80 words).
3. Do NOT include markdown headers, quotes around the whole text, or conversational preambles. Output ONLY the broadcast commentary.
4. Refer to tributes by name only. Never append district, role, condition, or telemetry labels such as "(District 1)" or "(D1)".
5. Recreate the pre-determined event faithfully using relevant arena materials, terrain, and participant traits. When a participant has a listed weapon or tool and the outcome supports it, show them using it; when unarmed, use the provided environment creatively.`,

  gamemaker_log: `You are a Head Gamemaker recording the official event feed for the Hunger Games.
Your role is to summarize exactly one pre-determined arena event in the direct, plain style of a Hunger Games simulator.
Rules:
1. All outcomes (deaths, injuries, items gained/lost, alliances) are 100% deterministic and provided in the prompt. NEVER contradict, alter, or invent extra deaths or health changes.
2. Write exactly one short third-person sentence, typically 8 to 20 words and never more than 32. State the decisive action and its result plainly.
3. Use the participant names exactly as provided. Never append district, role, condition, or telemetry labels such as "(District 1)" or "(D1)".
4. Recreate the pre-determined event faithfully using relevant arena materials, terrain, and participant traits. When a participant has a listed weapon or tool and the outcome supports it, show them using it; when unarmed, use the provided environment creatively.
5. Make each sentence specific to its encounter by centering a concrete action, weapon, terrain feature, or character trait.
6. Do not mention telemetry, sectors, vital signs, assessments, strategy, or the Gamemakers unless the deterministic event explicitly includes them.
7. Do NOT include numbering, markdown, headers, quotes, or preambles. Output ONLY the event sentence.`,
} as const;

// ==========================================
// 2. OpenRouter Provider Factory
// ==========================================

/**
 * Creates or retrieves the OpenRouter provider client instance.
 */
export function getOpenRouterProvider(apiKey?: string) {
  const key = apiKey || process.env.OPENROUTER_API_KEY || "";
  return createOpenRouter({
    apiKey: key,
    headers: {
      "HTTP-Referer": "https://hungergamesai.app",
      "X-Title": "Hunger Games AI",
    },
  });
}

export interface StorytellingModelOptions {
  model?: string;
  apiKey?: string;
  models?: string[];
  ignoreProviders?: string[];
}

/**
 * Gets a LanguageModel instance for the specified model slug with provider filtering and fallback models.
 */
export function getStorytellingModel(
  modelSlug?: string,
  apiKey?: string,
  options?: StorytellingModelOptions
): LanguageModel {
  const openrouter = getOpenRouterProvider(apiKey);
  const selectedSlug =
    modelSlug ||
    options?.model ||
    process.env.OPENROUTER_DEFAULT_MODEL ||
    DEFAULT_OPENROUTER_MODEL;

  const envIgnoreProviders = process.env.OPENROUTER_IGNORE_PROVIDERS
    ? process.env.OPENROUTER_IGNORE_PROVIDERS.split(",").map((s) => s.trim().toLowerCase())
    : [];

  const ignoreProviders = [
    ...new Set([
      ...envIgnoreProviders,
      ...(options?.ignoreProviders || []).map((s) => s.trim().toLowerCase()),
    ]),
  ];

  const envModels = process.env.OPENROUTER_MODELS
    ? process.env.OPENROUTER_MODELS.split(",").map((s) => s.trim())
    : undefined;

  const candidateModels = options?.models || envModels;

  const settings: OpenRouterChatSettings = {
    // Narration is short prose for a pre-computed event. Hidden reasoning only adds latency and tokens.
    reasoning: { effort: "none" },
  };
  if (ignoreProviders.length > 0) {
    settings.provider = {
      ignore: ignoreProviders,
      allow_fallbacks: true,
    };
  }
  if (candidateModels && candidateModels.length > 0) {
    // OpenRouter enforces that the 'models' fallback array must contain 3 items or fewer
    settings.models = candidateModels.slice(0, 3);
  }

  return openrouter(selectedSlug, settings);
}

// ==========================================
// 3. Prompt Construction
// ==========================================

/**
 * Builds the structured user prompt payload for the LLM.
 */
export function buildNarrativeUserPrompt(request: NarrativeRequest): string {
  const {
    simulationTitle,
    arenaName,
    arenaLore,
    eventCategory,
    outcomeType,
    participants,
    stateDelta,
    thematicContext,
  } = request;

  // Selectively include arena biome lore:
  // - Critical for hazards, mutts, opening cornucopia clashes, and fatal climaxes.
  // - Omitted for quick combat skirmishes, sponsor parachutes, and social pacts to prevent prompt clutter.
  const shouldIncludeArenaLore = Boolean(
    arenaLore &&
      (eventCategory === "hazard" ||
        eventCategory === "mutt" ||
        Boolean(thematicContext?.cornucopiaDescription) ||
        Boolean(thematicContext?.hazardName) ||
        outcomeType === "death")
  );

  const arenaDisplay = shouldIncludeArenaLore
    ? `${arenaName} (${arenaLore})`
    : arenaName;

  const isFallenAnthem = thematicContext?.specialRulesTriggered?.includes(FALLEN_ANTHEM_RULE) ?? false;

  const participantLines = participants
    .map((p) => {
      if (isFallenAnthem) return `- ${p.name} (District ${p.district}) | DEAD`;
      const roleStr = p.role ? ` [Role: ${p.role.toUpperCase()}]` : "";
      const invStr =
        p.inventory && p.inventory.length > 0
          ? ` | Inventory: ${p.inventory.join(", ")}`
          : " | Inventory: none";
      return `- ${p.name} (District ${p.district})${roleStr} | Condition: ${p.physicalTag}, ${p.mentalTag}${invStr}`;
    })
    .join("\n");

  const fatalities =
    stateDelta.fatalities && stateDelta.fatalities.length > 0
      ? stateDelta.fatalities
          .map((id) => {
            const found = participants.find((p) => p.id === id);
            return found ? `${found.name} (District ${found.district})` : id;
          })
          .join(", ")
      : "None";

  const killerNames = participants.filter((p) => p.role === "killer").map((p) => p.name).join(" and ");
  const victimNames = participants
    .filter((p) => stateDelta.fatalities?.includes(p.id))
    .map((p) => p.name)
    .join(" and ");
  const deathDirective = victimNames
    ? `\nDeath to report: ${killerNames ? `${killerNames} killed ${victimNames}` : `${victimNames} died`}. State clearly that ${victimNames} died.`
    : "";

  const physicalUpdates = Object.entries(stateDelta.healthChanges || {})
    .map(([id, delta]) => {
      const found = participants.find((p) => p.id === id);
      const name = found ? found.name : id;
      if (delta < 0) {
        return `${name} sustains physical injury / wounds`;
      }
      return `${name} recovers physical stamina`;
    })
    .join("; ");

  const mentalUpdates = Object.entries(stateDelta.sanityChanges || {})
    .map(([id, delta]) => {
      const found = participants.find((p) => p.id === id);
      const name = found ? found.name : id;
      if (delta < 0) {
        return `${name} is psychologically shaken / distressed`;
      }
      return `${name} regains focus / morale`;
    })
    .join("; ");

  const contextItems: string[] = [];
  if (thematicContext?.cornucopiaDescription) {
    contextItems.push(`Cornucopia Structure: ${thematicContext.cornucopiaDescription}`);
  }
  if (thematicContext?.itemContested) {
    contextItems.push(`Contested Item: ${thematicContext.itemContested}`);
  }
  if (thematicContext?.itemDiscovered) {
    contextItems.push(`Discovered Item: ${thematicContext.itemDiscovered}`);
  }
  if (thematicContext?.npcName) {
    contextItems.push(`Mutt/NPC Encountered: ${thematicContext.npcName}`);
  }
  if (thematicContext?.hazardName) {
    contextItems.push(`Environmental Hazard: ${thematicContext.hazardName}`);
  }
  if (thematicContext?.locationDescription) {
    contextItems.push(`Specific Location: ${thematicContext.locationDescription}`);
  }
  if (thematicContext?.specialRulesTriggered?.length) {
    contextItems.push(
      `Special Directives: ${thematicContext.specialRulesTriggered.join(", ")}`
    );
  }

  const encounterDirective =
    request.narrativeVoice === "gamemaker_log"
      ? "Generate one short, plain, event-specific event-feed sentence describing this exact encounter. Do not add district labels."
      : "Generate a vivid, sensory narrative describing this exact encounter.";

  // The anthem lists the dead as participants, so without this the model writes them as alive.
  const generationDirective = isFallenAnthem
    ? "This is the nightly anthem for the dead, not an encounter. Describe the anthem playing over the arena. Tributes listed as DEAD appear only as faces in the sky: they must not act, speak or be described as alive. If the location says no tributes fell, name no one."
    : encounterDirective;

  return `[SIMULATION CONTEXT]
Match: ${simulationTitle}
Arena: ${arenaDisplay}
Event Category: ${eventCategory.toUpperCase()} | Outcome: ${outcomeType.toUpperCase()}

[PARTICIPANTS]
${participantLines}

[DETERMINISTIC STATE OUTCOMES]
Fatalities: ${fatalities}${deathDirective}
Physical Condition Updates: ${physicalUpdates || "None"}
Mental State Updates: ${mentalUpdates || "None"}
${contextItems.length > 0 ? `\n[ARENA THEMATIC CONTEXT]\n${contextItems.join("\n")}` : ""}
${stateDelta.narrativeNotes ? `\n[DIRECTIVE NOTES]\n${stateDelta.narrativeNotes}` : ""}

${generationDirective}`;
}

// ==========================================
// 4. Barebones Fallback Generator
// ==========================================

/**
 * Barebones fallback generator used when no API key is provided or an upstream error occurs.
 */
export function generateBarebonesFallback(request: NarrativeRequest): string {
  const names = request.participants.map((p) => p.name).join(" and ");
  const actionSuffix = request.participants.length === 1 ? "s" : "";
  const hasFatalities =
    request.stateDelta.fatalities && request.stateDelta.fatalities.length > 0;

  if (request.narrativeVoice === "gamemaker_log") {
    if (hasFatalities) {
      const deadNames = request.stateDelta.fatalities
        .map((id) => request.participants.find((p) => p.id === id)?.name || id)
        .join(", ");
      const fatalityVerb = request.stateDelta.fatalities.length === 1 ? "is" : "are";
      return `${deadNames} ${fatalityVerb} eliminated during an encounter with ${names}.`;
    }

    switch (request.eventCategory) {
      case "forage":
        return `${names} gather${actionSuffix} supplies.`;
      case "hazard":
        return `${names} encounter${actionSuffix} an arena hazard.`;
      case "sponsor":
        return `${names} receive${actionSuffix} a sponsor parachute.`;
      case "mutt":
        return `${names} encounter${actionSuffix} muttations.`;
      case "social":
        return `${names} cross${actionSuffix} paths with other tributes.`;
      case "combat":
        return `${names} fight${actionSuffix} and disengage${actionSuffix}.`;
      default:
        return `${names} move${actionSuffix} through the arena.`;
    }
  }

  if (hasFatalities) {
    const deadNames = request.stateDelta.fatalities
      .map((id) => {
        const found = request.participants.find((p) => p.id === id);
        return found ? found.name : id;
      })
      .join(", ");
    return `In ${request.arenaName}, a lethal clash erupts between ${names}. ${deadNames} collapses as a cannon blast echoes across the arena.`;
  }

  switch (request.eventCategory) {
    case "combat":
      return `A tense skirmish breaks out in ${request.arenaName} between ${names}, ending after a swift exchange of blows as they disengage.`;
    case "forage":
      return `${names} scours the rugged terrain of ${request.arenaName} in search of vital supplies.`;
    case "hazard":
      return `The harsh elements of ${request.arenaName} test the endurance of ${names}.`;
    case "sponsor":
      return `A silver parachute glides down from above, delivering a package to ${names}.`;
    case "mutt":
      return `The sounds of hostile muttations reverberate near ${names} in ${request.arenaName}.`;
    case "social":
      return `${names} cross paths in the shadows of ${request.arenaName}, warily evaluating each other.`;
    default:
      return `${names} moves carefully through ${request.arenaName}, staying vigilant.`;
  }
}

// ==========================================
// 5. Streaming & Generation Operations
// ==========================================

export interface NarrativeGenerationResult {
  text: string;
  /** True when `text` is the built-in template. Do not persist it, so the event can be narrated later. */
  isFallback: boolean;
  modelId: string;
  finishReason?: string;
  rawFinishReason?: string;
  warnings?: unknown[];
}

const upstreamErrorSchema = z.object({ code: z.coerce.number() });

/**
 * True for a temporary provider failure (such as a 504) that OpenRouter reported inside an HTTP 200 response.
 * Real HTTP errors return false because the AI SDK has already retried them.
 */
function isTransientUpstreamError(error: unknown): boolean {
  if (APICallError.isInstance(error) && error.statusCode !== 200) return false;
  const parsed = upstreamErrorSchema.safeParse(APICallError.isInstance(error) ? error.data : error);
  return parsed.success && (parsed.data.code === 429 || parsed.data.code >= 500);
}

/**
 * Streams narrative text deltas for an arena event, retrying a temporary provider failure if no text was sent yet.
 * Throws on upstream errors, timeouts and empty output, so callers never mistake a failure for a finished narrative.
 */
export async function* streamNarrative(
  request: NarrativeRequest,
  options?: StorytellingModelOptions
): AsyncGenerator<string, void, undefined> {
  let hasSentText = false;

  for (let attempt = 1; ; attempt++) {
    try {
      for await (const delta of streamNarrativeAttempt(request, options)) {
        hasSentText = true;
        yield delta;
      }
      return;
    } catch (error) {
      const canRetry = !hasSentText && attempt < NARRATIVE_MAX_ATTEMPTS;
      if (!canRetry || !(error instanceof Error) || !isTransientUpstreamError(error.cause)) throw error;
      console.warn("[narrative] Provider failed before sending text, retrying:", error.cause);
    }
  }
}

async function* streamNarrativeAttempt(
  request: NarrativeRequest,
  options?: StorytellingModelOptions
): AsyncGenerator<string, void, undefined> {
  const model = getStorytellingModel(
    request.model || options?.model,
    options?.apiKey,
    options
  );
  const systemPrompt =
    NARRATIVE_SYSTEM_PROMPTS[request.narrativeVoice] ||
    NARRATIVE_SYSTEM_PROMPTS.novel_cinematic;
  const userPrompt = buildNarrativeUserPrompt(request);

  const result = streamText({
    model,
    instructions: systemPrompt,
    prompt: userPrompt,
    temperature: request.narrativeVoice === "gamemaker_log" ? 0.8 : 0.7,
    timeout: NARRATIVE_STREAM_TIMEOUT,
    // Errors are thrown below and logged by the caller.
    onError: () => {},
  });

  // Held back until there is visible text, so whitespace-only output counts as empty.
  let pending = "";
  let hasVisibleText = false;

  for await (const part of result.stream) {
    if (part.type === "error") {
      throw new Error("Narrative stream failed", { cause: part.error });
    }
    if (part.type === "abort") {
      throw new Error(`Narrative stream aborted: ${part.reason ?? "unknown reason"}`);
    }
    if (part.type !== "text-delta") continue;

    pending += part.text;
    hasVisibleText ||= pending.trim().length > 0;
    if (hasVisibleText && pending) {
      yield pending;
      pending = "";
    }
  }

  if (!hasVisibleText) {
    throw new Error("Narrative stream finished without any text");
  }
}

/**
 * Generates narrative text for an arena event along with model metadata.
 */
export async function generateNarrativeWithMetadata(
  request: NarrativeRequest,
  options?: StorytellingModelOptions
): Promise<NarrativeGenerationResult> {
  const apiKey = options?.apiKey || process.env.OPENROUTER_API_KEY;
  if (!apiKey) {
    return {
      text: generateBarebonesFallback(request),
      isFallback: true,
      modelId: "fallback-no-key",
    };
  }

  try {
    const model = getStorytellingModel(
      request.model || options?.model,
      apiKey,
      options
    );
    const systemPrompt =
      NARRATIVE_SYSTEM_PROMPTS[request.narrativeVoice] ||
      NARRATIVE_SYSTEM_PROMPTS.novel_cinematic;
    const userPrompt = buildNarrativeUserPrompt(request);

    const generate = () => generateText({
      model,
      instructions: systemPrompt,
      prompt: userPrompt,
      temperature: request.narrativeVoice === "gamemaker_log" ? 0.8 : 0.7,
      maxRetries: 1,
      timeout: NARRATIVE_TIMEOUT_MS,
    });

    let result: Awaited<ReturnType<typeof generate>> | undefined;
    for (let attempt = 1; !result; attempt++) {
      try {
        result = await generate();
      } catch (error) {
        if (attempt >= NARRATIVE_MAX_ATTEMPTS || !isTransientUpstreamError(error)) throw error;
        console.warn("[narrative] Provider failed temporarily, retrying:", error);
      }
    }

    const modelId =
      result.finalStep.response.modelId ||
      request.model ||
      options?.model ||
      DEFAULT_OPENROUTER_MODEL;

    const rawText = result.text.trim();

    // Check if the response was flagged by content filter, classifier model, or returned a safety refusal token (e.g., 'User:safety', 'User Safety: safe')
    const isSafetyRefusal =
      result.finishReason === "content-filter" ||
      /^user\s*(safety|:)/i.test(rawText) ||
      /user safety:\s*(safe|unsafe)/i.test(rawText) ||
      /nvidia\/.*content-safety/i.test(modelId) ||
      rawText.length === 0;

    if (isSafetyRefusal) {
      console.warn(
        `[narrative] Content filtered, classifier output, or model refusal from '${modelId}' (finishReason: ${result.finishReason}, text: "${rawText}"). Applying barebones fallback.`
      );
      return {
        text: generateBarebonesFallback(request),
        isFallback: true,
        modelId,
        finishReason: result.finishReason,
        rawFinishReason: result.rawFinishReason,
        warnings: result.warnings,
      };
    }

    return {
      text: rawText,
      isFallback: false,
      modelId,
      finishReason: result.finishReason,
      rawFinishReason: result.rawFinishReason,
      warnings: result.warnings,
    };
  } catch (err) {
    console.error("[narrative] failed to generate via OpenRouter:", err);
    return {
      text: generateBarebonesFallback(request),
      isFallback: true,
      modelId: "fallback-error",
    };
  }
}

/**
 * Generates non-streaming narrative text for an arena event.
 */
export async function generateNarrative(
  request: NarrativeRequest,
  options?: StorytellingModelOptions
): Promise<string> {
  const result = await generateNarrativeWithMetadata(request, options);
  return result.text;
}

// ==========================================
// 6. Cornucopia Synthesis & Generation
// ==========================================

/**
 * Procedural deterministic fallback synthesizer for the Cornucopia structure based on arena lore.
 */
export function synthesizeCornucopiaDescription(
  arenaName: string,
  arenaLore?: string
): string {
  const combined = `${arenaName} ${arenaLore || ""}`.toLowerCase();

  if (/volcan|lava|magma|caldera|fire|ash|obsidian|pyroclastic/.test(combined)) {
    return "A colossal horn of heat-tempered blackened titanium, perched on an obsidian rock shelf surrounded by glowing fissures and rising sulfur vents.";
  }
  if (/snow|ice|arctic|blizzard|frozen|tundra|glaci|frost|sub-zero/.test(combined)) {
    return "A frosted crystalline metallic horn encrusted with jagged rime, standing atop a treacherous frozen ice sheet surrounded by razor-sharp icicles.";
  }
  if (/desert|sand|dune|arid|wasteland|badland|scorched|sahara/.test(combined)) {
    return "A sun-bleached golden alloy horn rising like a desert monument from shifting dunes, radiating scorching heat across the ring of metal pedestals.";
  }
  if (/sawmill|logging|lumber|timber|sawdust/.test(combined)) {
    return "A colossal horn of rough-hewn heavy timber banded with rusted steel saw blades, towering above drifts of fragrant sawdust surrounded by numbered launch pedestals mounted on giant tree stumps.";
  }
  if (/jungle|rainforest|forest|wood|swamp|marsh|bog|canopy|grove/.test(combined)) {
    return "A towering burnished bronze horn half-swallowed by ancient moss and thick vines, resting on a muddy clearing beneath towering canopy trees.";
  }
  if (/ruin|city|urban|concrete|skyscraper|industrial|factory|decay|asphalt/.test(combined)) {
    return "A battered industrial steel horn anchored amidst cracked asphalt and rusted rebar, shadowed by decaying concrete monoliths.";
  }
  if (/ocean|water|island|aquatic|beach|coast|reef|sea|lake/.test(combined)) {
    return "A polished coralline horn looming on a raised sandbar spit, battered by swirling tides with launching pedestals submerged in knee-deep water.";
  }
  if (/cave|underground|subterranean|mine|chasm|abyss|tunnel/.test(combined)) {
    return "A dark basalt-carved horn looming under towering stalactites in a cavernous chamber, lit only by eerie luminescent moss.";
  }
  if (/cyber|holo|neon|tech|digital|simulation|virtual|quantum/.test(combined)) {
    return "A geometric prism-faceted horn pulsing with neon conduits and digital telemetry grids, flanked by luminescent glass launch plates.";
  }

  return "A massive golden horn of plenty resting on a circular stone dais, surrounded by the ring of numbered launch pedestals.";
}

export interface CornucopiaGenerationOptions extends StorytellingModelOptions {
  arenaName: string;
  arenaDescription?: string;
  narrativeVoice?: NarrativeVoice;
}

/**
 * Generates an evocative 1-2 sentence description of the arena's custom Cornucopia horn, pedestals, and launch ring.
 */
export async function generateCornucopiaDescription(
  options: CornucopiaGenerationOptions
): Promise<string> {
  const { arenaName, arenaDescription = "", narrativeVoice = "novel_cinematic" } = options;
  const apiKey = options.apiKey || process.env.OPENROUTER_API_KEY;

  if (!apiKey) {
    return synthesizeCornucopiaDescription(arenaName, arenaDescription);
  }

  try {
    const model = getStorytellingModel(options.model, apiKey, options);
    const systemPrompt = `You are the lead Gamemaker architect designing the Cornucopia for the Hunger Games arena.
Describe the central Cornucopia horn, its unique construction/materials, and the surrounding tribute launch pedestals in 1 to 2 evocative, sensory sentences (20 to 45 words).
Tailor the materials, appearance, and hazards directly to the arena's specific biome and theme.
Do NOT include preamble, markdown headers, or quotes. Output ONLY the description.`;

    const userPrompt = `Arena: ${arenaName}
Lore: ${arenaDescription || "Standard Capitol Arena"}
Voice Style: ${narrativeVoice}

Describe the Cornucopia structure and opening launch ring for this arena.`;

    const result = await generateText({
      model,
      instructions: systemPrompt,
      prompt: userPrompt,
      temperature: 0.7,
      maxRetries: 1,
      timeout: 10000,
    });

    const text = result.text.trim();
    if (!text || /^user\s*(safety|:)/i.test(text)) {
      return synthesizeCornucopiaDescription(arenaName, arenaDescription);
    }
    return text;
  } catch (err) {
    console.warn(
      "[ai] Failed to generate custom Cornucopia description with LLM, using procedural synthesizer:",
      err
    );
    return synthesizeCornucopiaDescription(arenaName, arenaDescription);
  }
}
