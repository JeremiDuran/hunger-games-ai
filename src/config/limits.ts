/** How many games one player may create and keep. The database enforces these numbers in `check_game_limits`. */
export interface GameLimits {
  /** Games created in the last 24 hours. Deleted games count too. */
  maxDaily: number;
  /** Games kept, including finished ones and the trash. */
  maxStored: number;
  /** Games not played to the end yet. Null for no limit. */
  maxUnfinished: number | null;
}

export const GUEST_GAME_LIMITS: GameLimits = { maxDaily: 5, maxStored: 10, maxUnfinished: 1 };
export const ACCOUNT_GAME_LIMITS: GameLimits = { maxDaily: 20, maxStored: 100, maxUnfinished: null };

/** How many AI requests are allowed. The database enforces these numbers in `claim_ai_request`. */
export interface AiLimits {
  hourly: number;
  daily: number;
}

export const GUEST_AI_LIMITS: AiLimits = { hourly: 100, daily: 150 };
export const ACCOUNT_AI_LIMITS: AiLimits = { hourly: 150, daily: 400 };

/** All players together. OpenRouter itself allows 1000 requests a day to free models, or 50 without purchased credits. */
export const APP_DAILY_AI_LIMIT = 1000;
/** All guests together. Anyone can become a new guest at any time, so guests cannot use up what accounts need. */
export const ALL_GUESTS_DAILY_AI_LIMIT = 500;
/** After this many failed tries an event keeps its built-in text. */
export const MAX_AI_ATTEMPTS_PER_EVENT = 3;

/** Every export reads all games of the player. The database enforces this number in `claim_account_export`. */
export const DAILY_EXPORT_LIMIT = 10;
