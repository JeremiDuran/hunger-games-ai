import { expect, it, vi } from "vitest";
import { logError } from "../log-error";

it("logs what helps to find a fault, but never the row or the hint of a database error", () => {
  const log = vi.spyOn(console, "error").mockImplementation(() => {});
  const databaseError = Object.assign(new Error("violates check constraint"), {
    code: "23514",
    details: "Failing row contains (Rue, a secret description)",
    hint: "a secret hint",
  });

  logError("Could not save", new Error("Save failed", { cause: databaseError }), { gameId: "game-1" });

  const logged = JSON.stringify(log.mock.calls);
  expect(logged).toContain("Save failed");
  expect(logged).toContain("23514");
  expect(logged).toContain("game-1");
  expect(logged).not.toContain("secret");
});
