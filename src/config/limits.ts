/** How many games one player may create and keep. The database enforces these numbers in `check_game_limits`. */
export interface GameLimits {
  /** Games created in the last 24 hours. Deleted games count too. */
  maxDaily: number;
  /** Games kept, including finished ones and the trash. */
  maxStored: number;
}

export const GAME_LIMITS: GameLimits = { maxDaily: 20, maxStored: 100 };

/**
 * AI requests of one player per hour, failed ones included. Credits limit what a player can use; this only stops
 * abuse, so it is above what the largest game needs. `claim_ai_request` enforces this number and the next two.
 */
export const PLAYER_HOURLY_AI_LIMIT = 300;
/** After this many tries in a day an event keeps its built-in text. */
export const MAX_AI_ATTEMPTS_PER_EVENT = 3;
/** All players together, per day (UTC): the brake on the OpenRouter bill. Afterwards everyone gets built-in texts. */
export const APP_DAILY_AI_BUDGET_USD = 0.5;
/**
 * Counts for a request when OpenRouter does not say what it cost, which includes every failed one. Above the most
 * expensive text that was measured.
 */
export const UNKNOWN_REQUEST_COST_USD = 0.0005;

/** Every export reads all games of the player. The database enforces this number in `claim_account_export`. */
export const DAILY_EXPORT_LIMIT = 10;
