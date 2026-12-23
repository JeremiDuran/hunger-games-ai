import { z } from "zod";
import { gameIdSchema } from "./game";
import { arenaSetupSchema } from "./setup";

export const ARCHIVE_VIEWS = ["all", "in_progress", "finished", "favorites", "archived", "trash"] as const;
export type ArchiveView = (typeof ARCHIVE_VIEWS)[number];

export const ARCHIVE_SORTS = ["newest", "oldest"] as const;

export const MAX_SEARCH_LENGTH = 80;
const MAX_GAMES_PER_ACTION = 50;

/** Position after the last game of a page. `playedAt` stays a string: a JS Date would drop microseconds. */
const CURSOR_SEPARATOR = "~";
const cursorSchema = z
  .string()
  .transform((value) => {
    const [playedAt, id] = value.split(CURSOR_SEPARATOR);
    return { playedAt, id };
  })
  .pipe(z.object({ playedAt: z.iso.datetime({ offset: true }), id: gameIdSchema }));

export type ArchiveCursor = z.infer<typeof cursorSchema>;

/** A repeated parameter (?view=a&view=b) arrives as an array; the first value wins. */
const firstValue = (value: unknown) => (Array.isArray(value) ? value[0] : value);

/** URL parameters of /archives. Bad values fall back to defaults, so an edited link never breaks the page. */
export const archiveSearchParamsSchema = z.object({
  view: z.preprocess(firstValue, z.enum(ARCHIVE_VIEWS)).catch("all"),
  q: z
    .preprocess(
      firstValue,
      // Postgres text cannot hold NUL characters.
      z.string().transform((value) => value.replaceAll("\0", "").trim().slice(0, MAX_SEARCH_LENGTH))
    )
    .catch(""),
  sort: z.preprocess(firstValue, z.enum(ARCHIVE_SORTS)).catch("newest"),
  after: z.preprocess(firstValue, cursorSchema.nullable()).catch(null),
});

export type ArchiveSearch = z.infer<typeof archiveSearchParamsSchema>;
export type ArchiveFilters = Omit<ArchiveSearch, "after">;

/** Link to a page of the archives. Defaults are left out to keep URLs short. */
export function archiveHref({ view, q, sort }: ArchiveFilters, after?: ArchiveCursor) {
  const query: Record<string, string> = {};
  if (view !== "all") query.view = view;
  if (q) query.q = q;
  if (sort !== "newest") query.sort = sort;
  if (after) query.after = `${after.playedAt}${CURSOR_SEPARATOR}${after.id}`;
  return { pathname: "/archives", query };
}

export const renameGameSchema = z.object({
  gameId: gameIdSchema,
  title: arenaSetupSchema.shape.simulationTitle,
});

export const setFavoriteSchema = z.object({
  gameId: gameIdSchema,
  isFavorite: z.boolean(),
});

const gameIdsSchema = z.array(gameIdSchema).min(1).max(MAX_GAMES_PER_ACTION);

export const moveGamesSchema = z.object({
  gameIds: gameIdsSchema,
  move: z.enum(["archive", "unarchive", "trash", "restore"]),
});

export const deleteGamesSchema = z.object({ gameIds: gameIdsSchema });

export type RenameGameInput = z.input<typeof renameGameSchema>;
export type SetFavoriteInput = z.input<typeof setFavoriteSchema>;
export type MoveGamesInput = z.input<typeof moveGamesSchema>;
export type DeleteGamesInput = z.input<typeof deleteGamesSchema>;
export type GameMove = MoveGamesInput["move"];
