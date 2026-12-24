import { createServerClient } from "@supabase/ssr";
import { AuthApiError, AuthSessionMissingError, type AuthError } from "@supabase/supabase-js";
import { NextRequest } from "next/server";
import { beforeEach, describe, expect, it, vi } from "vitest";
import proxy from "../proxy";

vi.mock("@supabase/ssr", () => ({ createServerClient: vi.fn() }));

const ORIGIN = "https://app.example";
const USER = { id: "user-1" };
const TOO_BUSY = new AuthApiError("Too many requests", 429, "over_request_rate_limit");

type CookieMethods = Parameters<typeof createServerClient>[2]["cookies"];

interface Session {
  user?: { id: string } | null;
  error?: AuthError;
  /** Runs when the session is renewed, as `@supabase/ssr` does it. */
  onGetUser?: (cookies: CookieMethods) => void;
}

function signedInAs({ user = null, error = user ? undefined : new AuthSessionMissingError(), onGetUser }: Session) {
  vi.mocked(createServerClient).mockImplementation(((_url: string, _key: string, options: { cookies: CookieMethods }) => ({
    auth: {
      getUser: async () => {
        onGetUser?.(options.cookies);
        return { data: { user }, error: error ?? null };
      },
    },
  })) as unknown as typeof createServerClient);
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
  it.each(["/", "/es", "/login", "/es/login", "/privacy", "/es/privacy"])("%s is open to everyone", async (path) => {
    signedInAs({});
    expect((await visit(path)).location).toBeNull();
  });

  it.each([
    "/lobby",
    "/setup",
    "/setup?from=g1",
    "/game/g1",
    "/game/g1/hub",
    "/archives?view=trash",
    "/presets",
    "/profile",
    "/a-page-added-later",
    "/privacy/more",
    "/login2",
  ])("%s asks a new visitor to sign in, in their language, and then brings them back", async (path) => {
    signedInAs({});
    for (const [prefix, next] of [["", path], ["/es", `/es${path}`]]) {
      const { location } = await visit(next);
      expect(location).toBe(`${ORIGIN}${prefix}/login?next=${encodeURIComponent(next)}`);
    }

    signedInAs({ user: USER });
    const { location } = await visit(`/login?next=${encodeURIComponent(path)}`);
    expect(location).toBe(`${ORIGIN}${path}`);
  });

  it.each([
    ["/", "/lobby"],
    ["/es", "/es/lobby"],
    ["/login", "/lobby"],
    ["/archives", null],
    ["/privacy", null],
  ])("a signed-in visitor of %s goes to %s", async (path, expected) => {
    signedInAs({ user: USER });
    expect((await visit(path)).location).toBe(expected && `${ORIGIN}${expected}`);
  });

  it.each(["/", "/login", "/lobby", "/es/archives", "/game/g1"])(
    "%s sends nobody away while Supabase is too busy to recognise them",
    async (path) => {
      signedInAs({ error: TOO_BUSY });
      expect((await visit(path)).location).toBeNull();
    }
  );

  it.each(["/%09/evil.example", "//evil.example", "/%5Cevil.example", "https://evil.example"])(
    "never sends a member to another site for next=%s",
    async (next) => {
      signedInAs({ user: USER });
      const { location } = await visit(`/login?next=${next}`);
      expect(location).toBe(`${ORIGIN}/lobby`);
    }
  );
});

describe("the session", () => {
  const renewed = {
    user: USER,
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
