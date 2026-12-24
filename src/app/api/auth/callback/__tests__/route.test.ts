import { NextRequest } from "next/server";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { createAuthClient } from "@/lib/supabase/server";
import { GET } from "../route";

vi.mock("@/lib/supabase/server", () => ({ createAuthClient: vi.fn() }));

const exchangeCodeForSession = vi.fn();

async function open(query: string, headers: Record<string, string> = {}) {
  const response = await GET(new NextRequest(`http://internal:3000/api/auth/callback${query}`, { headers }));
  return response.headers.get("location");
}

beforeEach(() => {
  vi.stubEnv("SITE_URL", "https://app.example");
  vi.spyOn(console, "error").mockImplementation(() => {});
  exchangeCodeForSession.mockReset().mockResolvedValue({ error: null });
  vi.mocked(createAuthClient).mockResolvedValue({ exchangeCodeForSession } as unknown as Awaited<
    ReturnType<typeof createAuthClient>
  >);
});

describe("GET /api/auth/callback", () => {
  it("signs in and continues to the requested page", async () => {
    expect(await open("?code=abc&next=/profile")).toBe("https://app.example/profile");
    expect(exchangeCodeForSession).toHaveBeenCalledWith("abc");
  });

  it.each(["//evil.example", "/%09/evil.example", "https://evil.example", "@evil.example", ".evil.example"])(
    "ignores next=%s",
    async (next) => {
      expect(await open(`?code=abc&next=${next}`)).toBe("https://app.example/lobby");
    }
  );

  it("ignores the host names that the request claims", async () => {
    const location = await open("?code=abc", { host: "evil.example", "x-forwarded-host": "evil.example" });
    expect(location).toBe("https://app.example/lobby");
  });

  it.each(["", "?code=used"])("returns to the login page when %j cannot be used", async (query) => {
    exchangeCodeForSession.mockResolvedValue({ error: { code: "flow_state_not_found" } });
    expect(await open(query)).toBe("https://app.example/login?error=auth_callback_failed");
  });
});
