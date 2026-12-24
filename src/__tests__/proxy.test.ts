import { createServerClient } from "@supabase/ssr";
import { createClient } from "@supabase/supabase-js";
import { NextRequest } from "next/server";
import { beforeEach, describe, expect, it, vi } from "vitest";
import proxy from "../proxy";

vi.mock("@supabase/ssr", () => ({ createServerClient: vi.fn() }));
vi.mock("@supabase/supabase-js", () => ({ createClient: vi.fn() }));

const ORIGIN = "https://app.example";
const GUEST = { id: "guest-1", is_anonymous: true };
const MEMBER = { id: "member-1", is_anonymous: false };

type CookieMethods = Parameters<typeof createServerClient>[2]["cookies"];

function token(claims: object) {
  return `header.${Buffer.from(JSON.stringify(claims)).toString("base64url")}.signature`;
}

interface Session {
  user?: { id: string; is_anonymous: boolean } | null;
  guestGame?: { id: string } | null;
  gameError?: Error;
  /** What the session cookie still says about the user. */
  tokenIsGuest?: boolean;
  /** Runs when the session is renewed, as `@supabase/ssr` does it. */
  onGetUser?: (cookies: CookieMethods) => void;
}

function signedInAs({ user = null, guestGame = null, gameError, tokenIsGuest, onGetUser }: Session) {
  const refreshSession = vi.fn();
  const query = {
    select: vi.fn().mockReturnThis(),
    eq: vi.fn().mockReturnThis(),
    is: vi.fn().mockReturnThis(),
    order: vi.fn().mockReturnThis(),
    limit: vi.fn().mockReturnThis(),
    maybeSingle: vi.fn().mockResolvedValue({ data: guestGame, error: gameError ?? null }),
  };

  vi.mocked(createServerClient).mockImplementation(((_url: string, _key: string, options: { cookies: CookieMethods }) => ({
    auth: {
      getUser: async () => {
        onGetUser?.(options.cookies);
        return { data: { user } };
      },
      getSession: async () => ({
        data: { session: { access_token: token({ is_anonymous: tokenIsGuest ?? user?.is_anonymous }) } },
      }),
      refreshSession,
    },
  })) as unknown as typeof createServerClient);
  vi.mocked(createClient).mockReturnValue({ from: () => query } as unknown as ReturnType<typeof createClient>);
  return { query, refreshSession };
}

async function visit(path: string, headers: Record<string, string> = {}) {
  const response = await proxy(new NextRequest(`${ORIGIN}${path}`, { headers }));
  return { response, location: response.headers.get("location") };
}

beforeEach(() => {
  vi.stubEnv("NEXT_PUBLIC_SUPABASE_URL", "https://mock.supabase.co");
  vi.stubEnv("NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY", "mock-publishable-key");
  vi.stubEnv("SUPABASE_SECRET_KEY", "mock-secret-key");
  vi.spyOn(console, "error").mockImplementation(() => {});
});

describe("where visitors go", () => {
  it.each([
    ["a new visitor stays on the landing page", {}, "/", null],
    ["a new visitor can open the setup", {}, "/setup", null],
    ["members go from the landing page to the lobby", { user: MEMBER }, "/", "/lobby"],
    ["members keep their language", { user: MEMBER }, "/es", "/es/lobby"],
    ["guests return to their game", { user: GUEST, guestGame: { id: "g1" } }, "/", "/game/g1/hub"],
    ["guests keep their language", { user: GUEST, guestGame: { id: "g1" } }, "/es", "/es/game/g1/hub"],
    ["guests without a game go to the setup", { user: GUEST }, "/", "/setup"],
    ["guests go to the setup when their game cannot be read", { user: GUEST, gameError: new Error("down") }, "/", "/setup"],
    ["guests cannot open the archives", { user: GUEST }, "/archives", "/login?next=%2Farchives"],
    ["guests cannot open the presets", { user: GUEST }, "/es/presets", "/es/login?next=%2Fes%2Fpresets"],
    ["guests can open their profile", { user: GUEST }, "/profile", null],
    ["new visitors have no profile", {}, "/profile", "/login?next=%2Fprofile"],
    ["members can open the archives", { user: MEMBER }, "/archives", null],
    ["members skip the login page", { user: MEMBER }, "/login?next=/archives", "/archives"],
    ["a path that only starts like a protected one is open", {}, "/profiles", null],
  ] satisfies [string, Session, string, string | null][])("%s", async (_name, session, path, expected) => {
    signedInAs(session);
    const { location } = await visit(path);
    expect(location).toBe(expected && `${ORIGIN}${expected}`);
  });

  it.each(["/%09/evil.example", "//evil.example", "/%5Cevil.example", "https://evil.example"])(
    "never sends a member to another site for next=%s",
    async (next) => {
      signedInAs({ user: MEMBER });
      const { location } = await visit(`/login?next=${next}`);
      expect(location).toBe(`${ORIGIN}/lobby`);
    }
  );

  it("does not send guests to a game in the trash", async () => {
    const { query } = signedInAs({ user: GUEST });
    await visit("/");
    expect(query.is).toHaveBeenCalledWith("deleted_at", null);
  });
});

describe("the session", () => {
  const renewed = {
    user: MEMBER,
    onGetUser: (cookies: CookieMethods) =>
      cookies.setAll?.(
        [{ name: "sb-mock-auth-token", value: "renewed", options: { httpOnly: true, maxAge: 34_560_000, path: "/" } }],
        { "Cache-Control": "private, no-store" }
      ),
  };

  it.each(["/lobby", "/"])("is saved in the browser and kept out of caches on %s", async (path) => {
    signedInAs(renewed);
    const { response } = await visit(path);

    const cookie = response.headers.getSetCookie().find((line) => line.startsWith("sb-mock-auth-token="));
    expect(cookie).toContain("sb-mock-auth-token=renewed");
    expect(cookie).toContain("HttpOnly");
    expect(cookie).toContain("Max-Age=2592000");
    expect(response.headers.get("cache-control")).toBe("private, no-store");
  });

  it("reaches the page after it was renewed", async () => {
    signedInAs(renewed);
    const { response } = await visit("/lobby", { cookie: "sb-mock-auth-token=old" });
    expect(response.headers.get("x-middleware-request-cookie")).toContain("sb-mock-auth-token=renewed");
  });

  it("asks for cookies that scripts cannot read", async () => {
    signedInAs({});
    await visit("/");
    expect(vi.mocked(createServerClient).mock.lastCall?.[2].cookieOptions).toMatchObject({
      httpOnly: true,
      sameSite: "lax",
    });
  });

  it("gets a new token once a guest has confirmed their email elsewhere", async () => {
    const outdated = signedInAs({ user: MEMBER, tokenIsGuest: true });
    await visit("/lobby");
    expect(outdated.refreshSession).toHaveBeenCalledOnce();

    const current = signedInAs({ user: MEMBER });
    await visit("/lobby");
    expect(current.refreshSession).not.toHaveBeenCalled();
  });
});

describe("the content security policy", () => {
  it("allows only scripts with the nonce of this response, and tells Next.js that nonce", async () => {
    signedInAs({});
    const [first, second] = [await visit("/"), await visit("/")];
    const policy = first.response.headers.get("content-security-policy");

    expect(policy).toMatch(/script-src 'self' 'nonce-[A-Za-z0-9+/=]{24}' 'strict-dynamic'/);
    expect(policy).not.toMatch(/script-src [^;]*unsafe/);
    expect(policy).toContain("frame-ancestors 'none'");
    expect(first.response.headers.get("x-middleware-request-content-security-policy")).toBe(policy);
    expect(second.response.headers.get("content-security-policy")).not.toBe(policy);
  });

  it("does not trust a policy sent by the visitor", async () => {
    signedInAs({});
    const { response } = await visit("/", { "content-security-policy": "script-src 'nonce-chosen'" });
    expect(response.headers.get("x-middleware-request-content-security-policy")).not.toContain("chosen");
  });
});
