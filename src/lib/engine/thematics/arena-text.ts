/** Pieces of the player's arena text, for the names and descriptions that the engine invents. */

/** Longer words are cut, so that an invented name stays short. */
const MAX_WORD_LENGTH = 24;

/** The words of 4 or more letters, capitalized. */
export function getArenaWords(text: string): string[] {
  return text
    .replace(/[^a-zA-Z0-9\s]/g, " ")
    .split(/\s+/)
    .filter((word) => word.length >= 4)
    .map((word) => word.charAt(0).toUpperCase() + word.slice(1, MAX_WORD_LENGTH).toLowerCase());
}

/**
 * The first characters of a text. `slice` counts emoji as two and can cut one in half. The database refuses such a
 * text, and because the engine always repeats the same result, the game could never go on.
 */
export function getArenaSnippet(text: string, maxCharacters: number): string {
  return Array.from(text).slice(0, maxCharacters).join("").trim();
}
