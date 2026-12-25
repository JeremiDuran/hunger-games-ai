/** Price of one text that the AI wrote and the app saved. Built-in texts, failed tries and replays are free. */
export const CREDITS_PER_TEXT = 1;

const roundToFive = (value: number) => Math.round(value / 5) * 5;

/**
 * About how many credits a complete game uses. The number of events depends on how the game goes, so this is a line
 * through simulated games of 12 to 48 tributes: `usual` is their average, and only one game in a hundred passes `high`.
 */
export function estimateGameCredits(tributeCount: number): { usual: number; high: number } {
  return {
    usual: roundToFive((3.2 * tributeCount - 9) * CREDITS_PER_TEXT),
    high: roundToFive((3.9 * tributeCount + 5) * CREDITS_PER_TEXT),
  };
}
