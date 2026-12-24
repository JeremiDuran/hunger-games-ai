export const ARENA_DRAFT_STORAGE_KEY = "hg_setup_arena_draft";
export const TRIBUTES_DRAFT_STORAGE_KEY = "hg_setup_tributes_draft";
export const RULES_DRAFT_STORAGE_KEY = "hg_setup_rules_draft";

/** For signing out: the next person on this device must not find the names and texts of the last one. */
export function clearSetupDrafts() {
  for (const key of [ARENA_DRAFT_STORAGE_KEY, TRIBUTES_DRAFT_STORAGE_KEY, RULES_DRAFT_STORAGE_KEY]) {
    try {
      window.localStorage.removeItem(key);
      window.sessionStorage.removeItem(key);
    } catch {
      // Storage is blocked, so nothing was saved either.
    }
  }
}
