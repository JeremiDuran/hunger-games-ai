import { describe, expect, it } from "vitest";
import { parseNextPath } from "../next-path";

describe("parseNextPath", () => {
  it.each([
    ["/archives", "/archives"],
    ["/es/archives", "/archives"],
    ["/en/archives?view=trash", "/archives?view=trash"],
    ["/es", "/"],
    ["/estate", "/estate"],
  ])("turns %s into %s", (next, expected) => {
    expect(parseNextPath(next)).toBe(expected);
  });

  it.each([null, "", "archives", "https://evil.example", "//evil.example", "/\\evil.example"])(
    "falls back to the lobby for %s",
    (next) => {
      expect(parseNextPath(next)).toBe("/lobby");
    }
  );

  it("never returns another site after removing the locale", () => {
    expect(parseNextPath("/es//evil.example")).toBe("/lobby");
  });

  it.each([
    "/\t/evil.example",
    "/\n/evil.example",
    "/\r/evil.example",
    "/\t\\evil.example",
    "/en/\t/evil.example",
    "/es/\t/evil.example",
    "/.//evil.example",
    "/x/..//evil.example",
    "/%2e//evil.example",
    "javascript:alert(1)",
  ])("falls back to the lobby for %j, which browsers can read as another site", (next) => {
    expect(parseNextPath(next)).toBe("/lobby");
  });
});
