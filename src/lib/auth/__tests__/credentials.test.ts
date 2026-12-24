import { beforeEach, describe, expect, it, vi } from "vitest";
import { createAuthClient, createDetachedAuthClient } from "@/lib/supabase/server";
import { cameFromEmailLink, checkPassword } from "../credentials";

vi.mock("@/lib/supabase/server", () => ({ createAuthClient: vi.fn(), createDetachedAuthClient: vi.fn() }));

const MEMBER = { id: "user-1", email: "member@capitol.example" };
const signInWithPassword = vi.fn();
const signOut = vi.fn();
const log = vi.spyOn(console, "warn").mockImplementation(() => {});

beforeEach(() => {
  vi.clearAllMocks();
  vi.mocked(createDetachedAuthClient).mockResolvedValue({ signInWithPassword, signOut } as unknown as Awaited<
    ReturnType<typeof createDetachedAuthClient>
  >);
});

describe("checkPassword", () => {
  it("closes the session it opened for the check, and only that one", async () => {
    signInWithPassword.mockResolvedValue({ error: null });
    expect(await checkPassword(MEMBER, "right")).toEqual({ ok: true });
    expect(signOut).toHaveBeenCalledExactlyOnceWith({ scope: "local" });
  });

  it.each([
    ["invalid_credentials", "wrongPassword"],
    ["over_request_rate_limit", "rateLimited"],
    ["something_new", "failed"],
  ])("turns %s into %s and records it without the address", async (code, error) => {
    signInWithPassword.mockResolvedValue({ error: { code } });
    expect(await checkPassword(MEMBER, "wrong")).toEqual({ ok: false, error });
    expect(JSON.parse(log.mock.calls[0][0])).toMatchObject({ event: "password_check_failed", userId: "user-1" });
    expect(log.mock.calls[0][0]).not.toContain("member@");
  });
});

describe("cameFromEmailLink", () => {
  const signedInWith = (method: string, minutesAgo: number) =>
    vi.mocked(createAuthClient).mockResolvedValue({
      getClaims: async () => ({
        data: { claims: { amr: [{ method, timestamp: Date.now() / 1000 - minutesAgo * 60 }] } },
      }),
    } as unknown as Awaited<ReturnType<typeof createAuthClient>>);

  it.each([
    ["recovery", 14, true],
    ["otp", 1, true],
    ["recovery", 16, false],
    ["password", 1, false],
    ["anonymous", 1, false],
  ])("%s, %i minutes ago: %s", async (method, minutesAgo, expected) => {
    signedInWith(method, minutesAgo);
    expect(await cameFromEmailLink()).toBe(expected);
  });

  it("is false without a session", async () => {
    vi.mocked(createAuthClient).mockResolvedValue({ getClaims: async () => ({ data: null }) } as unknown as Awaited<
      ReturnType<typeof createAuthClient>
    >);
    expect(await cameFromEmailLink()).toBe(false);
  });
});
