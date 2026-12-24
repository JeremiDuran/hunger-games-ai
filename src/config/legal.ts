/**
 * Facts the privacy page states. Keep them in step with what the code and the database do.
 * The minimum age is a decision of whoever publishes the app: check it against the law of each country it is offered in.
 */
export const LEGAL = {
  minimumAge: 14,
  /** Changes when the text of the privacy page changes. */
  privacyUpdated: "2026-12-24",
  /** `purge_inactive_guests()` in the database. */
  inactiveGuestDays: 90,
  /** `purge_trashed_games()` in the database. */
  trashDays: 30,
  /** `purge_usage_ledger()` in the database. */
  usageRecordDays: 30,
} as const;
