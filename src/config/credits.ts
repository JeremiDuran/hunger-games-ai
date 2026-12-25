import { NARRATORS, type Narrator } from "./narrators";

const roundToFive = (value: number) => Math.round(value / 5) * 5;

/**
 * About how many credits a complete game uses. The number of events depends on how the game goes, so this is a line
 * through simulated games of 12 to 48 tributes: `usual` is their average, and only one game in a hundred passes `high`.
 */
export function estimateGameCredits(tributeCount: number, narrator: Narrator): { usual: number; high: number } {
  const { credits } = NARRATORS[narrator];
  return {
    usual: roundToFive((3.2 * tributeCount - 9) * credits),
    high: roundToFive((3.9 * tributeCount + 5) * credits),
  };
}
