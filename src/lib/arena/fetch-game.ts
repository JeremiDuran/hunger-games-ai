import type { GameAllianceDbRow, GameDbRow, GamePhaseDbRow, TributeDbRow } from "./use-game-hub";

export interface GameData {
  game: GameDbRow;
  tributes: TributeDbRow[];
  alliances: GameAllianceDbRow[];
  /** In the order in which they were played. */
  phases: GamePhaseDbRow[];
}

export async function fetchGame(gameId: string): Promise<GameData> {
  const response = await fetch(`/api/game/${gameId}`);
  if (!response.ok) throw new Error(`Failed to load the game (status ${response.status})`);

  const data: GameData = await response.json();
  return { ...data, phases: data.phases.sort((a, b) => a.phase_order - b.phase_order) };
}
