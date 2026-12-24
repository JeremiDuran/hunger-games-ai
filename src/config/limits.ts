/** How many games one player may create and keep. The database enforces these numbers in `check_game_limits`. */
export interface GameLimits {
  /** Games created in the last 24 hours. Deleted games count too. */
  maxDaily: number;
  /** Games kept, including finished ones and the trash. */
  maxStored: number;
}

export const GAME_LIMITS: GameLimits = { maxDaily: 20, maxStored: 100 };

/** How many AI requests one player may make. The database enforces these numbers in `claim_ai_request`. */
export const PLAYER_AI_LIMITS = { hourly: 150, daily: 400 };

/** All players together. OpenRouter itself allows 1000 requests a day to free models, or 50 without purchased credits. */
export const APP_DAILY_AI_LIMIT = 1000;
/** After this many failed tries an event keeps its built-in text. */
export const MAX_AI_ATTEMPTS_PER_EVENT = 3;

/** Every export reads all games of the player. The database enforces this number in `claim_account_export`. */
export const DAILY_EXPORT_LIMIT = 10;
