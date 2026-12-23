/** Days a game stays in the trash. The daily job in the database uses the same number: purge_trashed_games(). */
export const TRASH_RETENTION_DAYS = 30;

const MS_PER_DAY = 24 * 60 * 60 * 1000;

/** Full or partial days before a trashed game is deleted for good. 0 means the next daily clean-up takes it. */
export function trashDaysLeft(deletedAt: Date, now: Date): number {
  const daysInTrash = (now.getTime() - deletedAt.getTime()) / MS_PER_DAY;
  return Math.min(TRASH_RETENTION_DAYS, Math.max(0, Math.ceil(TRASH_RETENTION_DAYS - daysInTrash)));
}
