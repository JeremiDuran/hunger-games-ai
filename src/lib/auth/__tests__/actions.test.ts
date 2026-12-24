import { cookies } from "next/headers";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { cameFromEmailLink, checkPassword } from "@/lib/auth/credentials";
import { getCurrentUser, type CurrentUser } from "@/lib/dal/session";
import { createAdminClient } from "@/lib/supabase/admin";
import { createAuthClient } from "@/lib/supabase/server";
import { TEST_USER } from "@/test/users";
import * as actions from "../actions";

// The minimum answer times would only slow the tests down.
vi.mock("node:timers/promises", () => ({ setTimeout: vi.fn() }));
vi.mock("next/headers", () => ({ cookies: vi.fn() }));
vi.mock("@/lib/auth/credentials", () => ({ cameFromEmailLink: vi.fn(), checkPassword: vi.fn() }));
vi.mock("@/lib/dal/session", () => ({ getCurrentUser: vi.fn() }));
vi.mock("@/lib/supabase/admin", () => ({ createAdminClient: vi.fn() }));
vi.mock("@/lib/supabase/server", () => ({ createAuthClient: vi.fn() }));

const NEW_PASSWORD = "correct horse battery";
const registration = {
  username: "Seneca",
  email: "seneca@capitol.example",
  password: NEW_PASSWORD,
  confirmPassword: NEW_PASSWORD,
};

const auth = {
  signInWithPassword: vi.fn(),
  signUp: vi.fn(),
  updateUser: vi.fn(),
  resetPasswordForEmail: vi.fn(),
  signOut: vi.fn(),
};
// The names in production and in development.
const SESSION_COOKIES = ["__Host-session.0", "sb-ref-auth-token.0"];
const deleteUser = vi.fn();
const deleteCookie = vi.fn();
const log = vi.spyOn(console, "warn").mockImplementation(() => {});

function signedInAs(user: CurrentUser | null) {
  vi.mocked(getCurrentUser).mockResolvedValue(user);
}

function refuse(code: string) {
  return { error: { code, status: 400 } };
}

beforeEach(() => {
  vi.clearAllMocks();
  vi.stubEnv("SITE_URL", "https://app.example");
  vi.stubEnv("SUPABASE_SECRET_KEY", "mock-secret-key");
  vi.spyOn(console, "error").mockImplementation(() => {});
  for (const method of [...Object.values(auth), deleteUser]) {
    method.mockResolvedValue({ data: { user: { id: "user-1" } }, error: null });
  }

  vi.mocked(createAuthClient).mockResolvedValue(auth as unknown as Awaited<ReturnType<typeof createAuthClient>>);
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
  it("signs up a new visitor", async () => {
    expect(await actions.register(registration)).toEqual({ ok: true });
    expect(auth.signUp).toHaveBeenCalledWith({
      email: registration.email,
      password: NEW_PASSWORD,
      options: {
        data: { username: "Seneca" },
        emailRedirectTo: "https://app.example/api/auth/callback?next=%2Flobby",
      },
    });
  });

  it.each(["email_exists", "user_already_exists", "over_email_send_rate_limit"])(
    "gives a new visitor the same answer when Supabase says %s",
    async (code) => {
      auth.signUp.mockResolvedValue(refuse(code));
      expect(await actions.register(registration)).toEqual({ ok: true });
    }
  );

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
    signedInAs(TEST_USER);
  });

  it("checks the current password, then signs the other devices out", async () => {
    expect(await actions.changePassword({ currentPassword: "old", ...passwords })).toEqual({ ok: true });
    expect(checkPassword).toHaveBeenCalledWith({ id: TEST_USER.id, email: TEST_USER.email }, "old");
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

  it("does nothing without a session", async () => {
    signedInAs(null);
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
  it("deletes the account of someone who knows the password", async () => {
    signedInAs(TEST_USER);
    expect(await actions.deleteAccount({ password: "old" })).toEqual({ ok: true });
    expect(deleteUser).toHaveBeenCalledWith("user-1");
    expect(deleteCookie).toHaveBeenCalledTimes(2);
  });

  it("keeps the account when the password is wrong", async () => {
    signedInAs(TEST_USER);
    vi.mocked(checkPassword).mockResolvedValue({ ok: false, error: "wrongPassword" });
    expect(await actions.deleteAccount({ password: "guess" })).toEqual({ ok: false, error: "wrongPassword" });
    expect(deleteUser).not.toHaveBeenCalled();
  });

  it("does nothing without a session", async () => {
    expect(await actions.deleteAccount({ password: "old" })).toEqual({ ok: false, error: "unauthorized" });
    expect(deleteUser).not.toHaveBeenCalled();
  });
});
