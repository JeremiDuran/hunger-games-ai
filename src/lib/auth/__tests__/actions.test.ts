import { cookies } from "next/headers";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { cameFromEmailLink, checkPassword } from "@/lib/auth/credentials";
import { getCurrentUser, verifySession, type CurrentUser } from "@/lib/dal/session";
import { createAdminClient } from "@/lib/supabase/admin";
import { createAuthClient, createClient } from "@/lib/supabase/server";
import { TEST_GUEST, TEST_MEMBER } from "@/test/users";
import * as actions from "../actions";

// The minimum answer times would only slow the tests down.
vi.mock("node:timers/promises", () => ({ setTimeout: vi.fn() }));
vi.mock("next/cache", () => ({ refresh: vi.fn() }));
vi.mock("next/headers", () => ({ cookies: vi.fn() }));
vi.mock("@/lib/auth/credentials", () => ({ cameFromEmailLink: vi.fn(), checkPassword: vi.fn() }));
vi.mock("@/lib/dal/session", () => ({ getCurrentUser: vi.fn(), verifySession: vi.fn() }));
vi.mock("@/lib/supabase/admin", () => ({ createAdminClient: vi.fn() }));
vi.mock("@/lib/supabase/server", () => ({ createAuthClient: vi.fn(), createClient: vi.fn() }));

const NEW_PASSWORD = "correct horse battery";
const registration = {
  username: "Seneca",
  email: "seneca@capitol.example",
  password: NEW_PASSWORD,
  confirmPassword: NEW_PASSWORD,
};

const auth = {
  signInAnonymously: vi.fn(),
  signInWithPassword: vi.fn(),
  signUp: vi.fn(),
  updateUser: vi.fn(),
  resetPasswordForEmail: vi.fn(),
  signOut: vi.fn(),
};
// The names in production and in development.
const SESSION_COOKIES = ["__Host-session.0", "sb-ref-auth-token.0"];
const deleteUser = vi.fn();
const saveProfile = vi.fn();
const deleteCookie = vi.fn();
const log = vi.spyOn(console, "warn").mockImplementation(() => {});

function signedInAs(user: CurrentUser | null) {
  vi.mocked(getCurrentUser).mockResolvedValue(user);
  vi.mocked(verifySession).mockResolvedValue({ user, isUnknown: false });
}

function refuse(code: string) {
  return { error: { code, status: 400 } };
}

beforeEach(() => {
  vi.clearAllMocks();
  vi.stubEnv("SITE_URL", "https://app.example");
  vi.stubEnv("SUPABASE_SECRET_KEY", "mock-secret-key");
  vi.spyOn(console, "error").mockImplementation(() => {});
  for (const method of [...Object.values(auth), deleteUser, saveProfile]) {
    method.mockResolvedValue({ data: { user: { id: "user-1" } }, error: null });
  }

  vi.mocked(createAuthClient).mockResolvedValue(auth as unknown as Awaited<ReturnType<typeof createAuthClient>>);
  vi.mocked(createClient).mockResolvedValue({
    from: () => ({ update: (values: object) => ({ eq: (_column: string, id: string) => saveProfile(id, values) }) }),
  } as unknown as Awaited<ReturnType<typeof createClient>>);
  vi.mocked(createAdminClient).mockReturnValue({ auth: { admin: { deleteUser } } } as unknown as ReturnType<
    typeof createAdminClient
  >);
  vi.mocked(cookies).mockResolvedValue({
    getAll: () => [...SESSION_COOKIES, "NEXT_LOCALE"].map((name) => ({ name, value: "x" })),
    delete: deleteCookie,
  } as unknown as Awaited<ReturnType<typeof cookies>>);
  signedInAs(null);
  vi.mocked(checkPassword).mockResolvedValue({ ok: true });
  vi.mocked(cameFromEmailLink).mockResolvedValue(false);
});

describe("startGuestSession", () => {
  it("creates one guest, and keeps whoever is already signed in", async () => {
    expect(await actions.startGuestSession()).toEqual({ ok: true });
    expect(auth.signInAnonymously).toHaveBeenCalledOnce();

    signedInAs(TEST_MEMBER);
    expect(await actions.startGuestSession()).toEqual({ ok: true });
    expect(auth.signInAnonymously).toHaveBeenCalledOnce();
  });

  it("does not replace a guest while Supabase is too busy to recognise them", async () => {
    vi.mocked(verifySession).mockResolvedValue({ user: null, isUnknown: true });
    expect(await actions.startGuestSession()).toEqual({ ok: false, error: "rateLimited" });
    expect(await actions.register(registration)).toEqual({ ok: false, error: "rateLimited" });
    expect(auth.signInAnonymously).not.toHaveBeenCalled();
    expect(auth.signUp).not.toHaveBeenCalled();
  });
});

describe("signIn", () => {
  it.each([
    ["invalid_credentials", "invalidCredentials"],
    ["email_not_confirmed", "emailNotConfirmed"],
    ["over_request_rate_limit", "rateLimited"],
    ["something_new", "failed"],
  ])("turns %s into %s and records the attempt without the address", async (code, error) => {
    auth.signInWithPassword.mockResolvedValue(refuse(code));
    expect(await actions.signIn({ email: "seneca@capitol.example", password: "wrong" })).toEqual({ ok: false, error });

    expect(log).toHaveBeenCalledOnce();
    expect(log.mock.lastCall?.[0]).toContain('"event":"sign_in_failed"');
    expect(log.mock.lastCall?.[0]).not.toContain("seneca");
  });

  it("does not ask Supabase about an invalid form", async () => {
    expect(await actions.signIn({ email: "nobody", password: "" })).toEqual({ ok: false, error: "invalid" });
    expect(auth.signInWithPassword).not.toHaveBeenCalled();
  });
});

describe("register", () => {
  const link = { emailRedirectTo: "https://app.example/api/auth/callback?next=%2Flobby" };

  it("signs up a new visitor", async () => {
    expect(await actions.register(registration)).toEqual({ ok: true });
    expect(auth.signUp).toHaveBeenCalledWith({
      email: registration.email,
      password: NEW_PASSWORD,
      options: { data: { username: "Seneca" }, ...link },
    });
  });

  it("lets a guest keep their account", async () => {
    signedInAs(TEST_GUEST);
    expect(await actions.register(registration)).toEqual({ ok: true });
    expect(auth.signUp).not.toHaveBeenCalled();
    expect(auth.updateUser.mock.calls).toEqual([
      [{ data: { username: "Seneca", requested_email: registration.email } }],
      [{ email: registration.email, password: NEW_PASSWORD }, link],
    ]);
    expect(saveProfile).toHaveBeenCalledWith("guest-1", { username: "Seneca" });
  });

  it("lets a guest correct the address and keep the password", async () => {
    signedInAs(TEST_GUEST);
    auth.updateUser
      .mockResolvedValueOnce({ error: null })
      .mockResolvedValueOnce(refuse("same_password"))
      .mockResolvedValueOnce({ error: null });
    expect(await actions.register(registration)).toEqual({ ok: true });
    expect(auth.updateUser).toHaveBeenLastCalledWith({ email: registration.email }, link);
  });

  it.each(["email_exists", "user_already_exists", "over_email_send_rate_limit"])(
    "gives a new visitor the same answer when Supabase says %s",
    async (code) => {
      auth.signUp.mockResolvedValue(refuse(code));
      expect(await actions.register(registration)).toEqual({ ok: true });
    }
  );

  it("saves the same details for a guest whether or not the address has an account", async () => {
    signedInAs(TEST_GUEST);
    auth.updateUser.mockResolvedValueOnce({ error: null }).mockResolvedValueOnce(refuse("email_exists"));
    expect(await actions.register(registration)).toEqual({ ok: true });
    expect(auth.updateUser.mock.calls[0]).toEqual([
      { data: { username: "Seneca", requested_email: registration.email } },
    ]);
    expect(saveProfile).toHaveBeenCalledWith("guest-1", { username: "Seneca" });
  });

  it("never logs the address", async () => {
    auth.signUp.mockResolvedValue(refuse("user_already_exists"));
    await actions.register(registration);
    expect(log.mock.calls.flat().join()).toContain("registration_requested");
    expect(log.mock.calls.flat().join()).not.toContain("seneca");
  });

  it("applies the password rules on the server", async () => {
    const weak = { ...registration, password: "short", confirmPassword: "short" };
    expect(await actions.register(weak)).toEqual({ ok: false, error: "invalid" });
    expect(auth.signUp).not.toHaveBeenCalled();
  });
});

describe("requestPasswordReset", () => {
  it.each([{ error: null }, refuse("over_email_send_rate_limit"), refuse("user_not_found")])(
    "answers the same for %o",
    async (result) => {
      auth.resetPasswordForEmail.mockResolvedValue(result);
      expect(await actions.requestPasswordReset({ email: "seneca@capitol.example" })).toEqual({ ok: true });
    }
  );
});

describe("changePassword", () => {
  const passwords = { password: NEW_PASSWORD, confirmPassword: NEW_PASSWORD };

  beforeEach(() => {
    signedInAs(TEST_MEMBER);
  });

  it("checks the current password, then signs the other devices out", async () => {
    expect(await actions.changePassword({ currentPassword: "old", ...passwords })).toEqual({ ok: true });
    expect(checkPassword).toHaveBeenCalledWith({ id: TEST_MEMBER.id, email: TEST_MEMBER.email }, "old");
    expect(auth.signOut).toHaveBeenCalledWith({ scope: "others" });
  });

  it("changes nothing when the current password is wrong", async () => {
    vi.mocked(checkPassword).mockResolvedValue({ ok: false, error: "wrongPassword" });
    expect(await actions.changePassword({ currentPassword: "guess", ...passwords })).toEqual({
      ok: false,
      error: "wrongPassword",
    });
    expect(auth.updateUser).not.toHaveBeenCalled();
  });

  it("goes without the current password only after a recovery email", async () => {
    expect(await actions.changePassword(passwords)).toEqual({ ok: false, error: "wrongPassword" });
    expect(auth.updateUser).not.toHaveBeenCalled();

    vi.mocked(cameFromEmailLink).mockResolvedValue(true);
    expect(await actions.changePassword(passwords)).toEqual({ ok: true });
  });

  it.each([null, TEST_GUEST])("refuses %o", async (user) => {
    signedInAs(user);
    expect(await actions.changePassword({ currentPassword: "old", ...passwords })).toEqual({
      ok: false,
      error: "unauthorized",
    });
  });
});

describe("signOut", () => {
  it("ends the session of this device", async () => {
    expect(await actions.signOut()).toEqual({ ok: true });
    expect(auth.signOut).toHaveBeenCalledWith({ scope: "local" });
    expect(deleteCookie).not.toHaveBeenCalled();
  });

  it("forgets the session even when Supabase cannot be reached", async () => {
    auth.signOut.mockResolvedValue(refuse("unexpected_failure"));
    expect(await actions.signOut()).toEqual({ ok: true });
    expect(deleteCookie.mock.calls).toEqual(SESSION_COOKIES.map((name) => [name]));
  });
});

describe("deleteAccount", () => {
  it("deletes a member who knows the password", async () => {
    signedInAs(TEST_MEMBER);
    expect(await actions.deleteAccount({ password: "old" })).toEqual({ ok: true });
    expect(deleteUser).toHaveBeenCalledWith("user-1");
    expect(deleteCookie).toHaveBeenCalledTimes(2);
  });

  it.each([{}, { password: "guess" }])("keeps a member's account for %o", async (input) => {
    signedInAs(TEST_MEMBER);
    vi.mocked(checkPassword).mockResolvedValue({ ok: false, error: "wrongPassword" });
    expect(await actions.deleteAccount(input)).toEqual({ ok: false, error: "wrongPassword" });
    expect(deleteUser).not.toHaveBeenCalled();
  });

  it("deletes a guest, who has no password", async () => {
    signedInAs(TEST_GUEST);
    expect(await actions.deleteAccount({})).toEqual({ ok: true });
    expect(deleteUser).toHaveBeenCalledWith("guest-1");
  });

  it("does nothing without a session", async () => {
    expect(await actions.deleteAccount({ password: "old" })).toEqual({ ok: false, error: "unauthorized" });
    expect(deleteUser).not.toHaveBeenCalled();
  });
});
