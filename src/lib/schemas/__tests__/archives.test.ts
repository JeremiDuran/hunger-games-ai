import { describe, expect, it } from "vitest";
import { archiveHref, archiveSearchParamsSchema, MAX_SEARCH_LENGTH, moveGamesSchema } from "../archives";

const DEFAULTS = { view: "all", q: "", sort: "newest", after: null };
const cursor = { playedAt: "2026-12-24T10:00:00.123456+00:00", id: "0b9f7a52-3c1d-4e8f-9a6b-1c2d3e4f5a6b" };

describe("archiveSearchParamsSchema", () => {
  it("uses the defaults without parameters", () => {
    expect(archiveSearchParamsSchema.parse({})).toEqual(DEFAULTS);
  });

  it.each([
    { view: "nope", sort: "sideways", after: "garbage" },
    { after: `yesterday~${cursor.id}` },
    { after: `${cursor.playedAt}~not-a-uuid` },
    { after: "~" },
    { q: "   " },
    { q: "\0" },
  ])("falls back to the defaults for %o", (params) => {
    expect(archiveSearchParamsSchema.parse(params)).toEqual(DEFAULTS);
  });

  it("keeps the first value of a repeated parameter", () => {
    expect(archiveSearchParamsSchema.parse({ view: ["trash", "all"], q: ["cat", "dog"] })).toMatchObject({
      view: "trash",
      q: "cat",
    });
  });

  it("shortens a search that is too long", () => {
    expect(archiveSearchParamsSchema.parse({ q: "x".repeat(500) }).q).toHaveLength(MAX_SEARCH_LENGTH);
  });
});

describe("archiveHref", () => {
  it("leaves the defaults out", () => {
    expect(archiveHref({ view: "all", q: "", sort: "newest" })).toEqual({ pathname: "/archives", query: {} });
  });

  it("round-trips through the URL without losing microseconds", () => {
    const filters = { view: "finished", q: "50% & more", sort: "oldest" } as const;
    const url = new URLSearchParams(archiveHref(filters, cursor).query).toString();
    expect(archiveSearchParamsSchema.parse(Object.fromEntries(new URLSearchParams(url)))).toEqual({
      ...filters,
      after: cursor,
    });
  });
});

describe("moveGamesSchema", () => {
  it.each([
    [0, false],
    [1, true],
    [50, true],
    [51, false],
  ])("with %i games is valid: %s", (count, isValid) => {
    const gameIds = Array.from({ length: count }, () => cursor.id);
    expect(moveGamesSchema.safeParse({ gameIds, move: "trash" }).success).toBe(isValid);
  });
});
