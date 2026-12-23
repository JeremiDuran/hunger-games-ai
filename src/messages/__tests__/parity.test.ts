import { describe, expect, it } from "vitest";
import en from "../en.json";
import es from "../es.json";

function keysOf(messages: object, prefix = ""): string[] {
  return Object.entries(messages).flatMap(([key, value]) =>
    value && typeof value === "object" ? keysOf(value, `${prefix}${key}.`) : [`${prefix}${key}`]
  );
}

describe("message files", () => {
  it("have the same keys in every language", () => {
    expect(keysOf(es).sort()).toEqual(keysOf(en).sort());
  });
});
