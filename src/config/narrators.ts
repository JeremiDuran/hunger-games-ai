import type { Enums } from "@/types/database";

export type Narrator = Enums<"narrator">;

interface NarratorConfig {
  /** Price of one text that the AI wrote and the app saved. Built-in texts, failed tries and replays are free. */
  credits: number;
  /** OpenRouter slug of the model that writes the story. Must not need reasoning, which the app turns off. */
  model: string;
  /** Another company's model, which OpenRouter asks when every provider of the first one fails. */
  fallback: string | null;
}

export const NARRATORS: Record<Narrator, NarratorConfig> = {
  // Creative, follows the event faithfully and has dozens of providers that keep nothing.
  standard: { credits: 1, model: "deepseek/deepseek-v4.1-flash-1214", fallback: "google/gemma-4-31b-it" },
  // Costs about four times as much. Without a fallback, because nobody should pay this price for a cheaper model:
  // when it fails, the player gets the free built-in text.
  premium: { credits: 4, model: "anthropic/claude-haiku-5.5", fallback: null },
};

export const NARRATOR_IDS = ["standard", "premium"] as const satisfies readonly Narrator[];
export const DEFAULT_NARRATOR: Narrator = "standard";
