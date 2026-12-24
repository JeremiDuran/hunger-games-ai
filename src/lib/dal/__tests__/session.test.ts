import { AuthApiError, AuthSessionMissingError, type AuthError } from "@supabase/supabase-js";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { redirect } from "@/i18n/navigation";
import { createAuthClient } from "@/lib/supabase/server";
import { requireUser } from "../session";

vi.mock("next-intl/server", () => ({ getLocale: async () => "es" }));
vi.mock("@/i18n/navigation", () => ({
  getPathname: ({ href, locale }: { href: string; locale: string }) => `/${locale}${href}`,
  redirect: vi.fn(() => {
    throw new Error("redirected");
  }),
}));
vi.mock("@/lib/supabase/server", () => ({ createAuthClient: vi.fn(), createClient: vi.fn() }));

function answer(user: { id: string; email?: string } | null, error: AuthError | null = null) {
  vi.mocked(createAuthClient).mockResolvedValue({
    getUser: async () => ({ data: { user }, error }),
  } as unknown as Awaited<ReturnType<typeof createAuthClient>>);
}

beforeEach(() => {
  vi.clearAllMocks();
  vi.spyOn(console, "error").mockImplementation(() => {});
});

describe("requireUser", () => {
  it("returns the signed-in user", async () => {
    answer({ id: "user-1", email: "seneca@capitol.example" });
    expect(await requireUser("/archives")).toEqual({ id: "user-1", email: "seneca@capitol.example" });
    expect(redirect).not.toHaveBeenCalled();
  });

  it("sends a signed-out visitor to the login page, which knows where to return", async () => {
    answer(null, new AuthSessionMissingError());
    await expect(requireUser("/archives")).rejects.toThrow("redirected");
    expect(redirect).toHaveBeenCalledWith({
      href: { pathname: "/login", query: { next: "/es/archives" } },
      locale: "es",
    });
  });

  it("fails instead of asking for a new sign-in while Supabase is too busy", async () => {
    answer(null, new AuthApiError("Too many requests", 429, "over_request_rate_limit"));
    await expect(requireUser("/archives")).rejects.toThrow("could not say who the visitor is");
    expect(redirect).not.toHaveBeenCalled();
  });
});
