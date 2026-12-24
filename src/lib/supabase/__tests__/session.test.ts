import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { createDataClient, createSessionAuth, getVisitorHeaders, isAuthUnavailable } from "../session";

const COOKIE = "sb-mock-auth-token";
const fetchMock = vi.fn<typeof fetch>();
const setAll = vi.fn();

function base64(value: object) {
  return Buffer.from(JSON.stringify(value)).toString("base64url");
}

/** A session as the browser holds it. One that has expired must be renewed before it can be used. */
function sessionCookie({ isExpired }: { isExpired: boolean }) {
  const expiresAt = Math.floor(Date.now() / 1000) + (isExpired ? -60 : 3600);
  const accessToken = `${base64({ alg: "HS256" })}.${base64({ sub: "user-1", exp: expiresAt })}.signature`;
  const session = {
    access_token: accessToken,
    refresh_token: "refresh-1",
    token_type: "bearer",
    expires_in: 3600,
    expires_at: expiresAt,
    user: { id: "user-1" },
  };
  return { accessToken, cookie: { name: COOKIE, value: `base64-${base64(session)}` } };
}

function createAuth(cookies: { name: string; value: string }[], headers: Record<string, string> = {}) {
  return createSessionAuth({ getAll: () => cookies, setAll }, new Headers(headers));
}

beforeEach(() => {
  vi.clearAllMocks();
  vi.stubEnv("NEXT_PUBLIC_SUPABASE_URL", "https://mock.supabase.co");
  vi.stubEnv("NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY", "publishable-key");
  vi.stubEnv("SUPABASE_SECRET_KEY", "secret-key");
  vi.stubEnv("CLIENT_IP_HEADER", undefined);
  vi.stubGlobal("fetch", fetchMock);
  vi.spyOn(console, "warn").mockImplementation(() => {});
  vi.spyOn(console, "error").mockImplementation(() => {});
});

afterEach(() => {
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
});

describe("renewing an expired session", () => {
  it("keeps the session in the browser when Supabase is too busy", async () => {
    fetchMock.mockImplementation(async () =>
      Response.json({ code: 429, error_code: "over_request_rate_limit", msg: "Too many requests" }, { status: 429 })
    );

    const { data, error } = await createAuth([sessionCookie({ isExpired: true }).cookie]).getUser();

    expect(data.user).toBeNull();
    expect(error?.status).toBe(429);
    expect(setAll).not.toHaveBeenCalled();
  });

  it("forgets a session that Supabase says is over", async () => {
    fetchMock.mockImplementation(async () =>
      Response.json({ code: 400, error_code: "refresh_token_not_found", msg: "Not found" }, { status: 400 })
    );

    await createAuth([sessionCookie({ isExpired: true }).cookie]).getUser();

    expect(setAll.mock.calls.flatMap(([cookies]) => cookies)).toContainEqual(
      expect.objectContaining({ name: COOKIE, value: "", options: expect.objectContaining({ maxAge: 0 }) })
    );
  });
});

describe("isAuthUnavailable", () => {
  const askWith = async (answer: typeof fetch) => {
    fetchMock.mockImplementation(answer);
    return (await createAuth([sessionCookie({ isExpired: false }).cookie]).getUser()).error;
  };

  it.each([429, 500, 503])("is true for status %i", async (status) => {
    expect(isAuthUnavailable(await askWith(async () => Response.json({ msg: "busy" }, { status })))).toBe(true);
  });

  it("is true when Supabase cannot be reached", async () => {
    expect(isAuthUnavailable(await askWith(async () => Promise.reject(new TypeError("fetch failed"))))).toBe(true);
  });

  it("is false for a session that is over, and without one", async () => {
    const isOver = { code: 403, error_code: "session_not_found", msg: "Not found" };
    expect(isAuthUnavailable(await askWith(async () => Response.json(isOver, { status: 403 })))).toBe(false);
    expect(isAuthUnavailable((await createAuth([]).getUser()).error)).toBe(false);
  });
});

describe("the visitor's address", () => {
  it("is taken from the end of the header, where the hosting platform writes it", () => {
    vi.stubEnv("CLIENT_IP_HEADER", "x-forwarded-for");
    const headers = new Headers({ "x-forwarded-for": "1.1.1.1, 203.0.113.7" });
    expect(getVisitorHeaders(headers)).toEqual({ "sb-forwarded-for": "203.0.113.7" });
  });

  it.each([
    ["no header is configured", undefined, { "x-forwarded-for": "1.1.1.1" }],
    ["the header is missing", "x-real-ip", { "x-forwarded-for": "1.1.1.1" }],
  ])("is not sent when %s", (_label, name, headers) => {
    vi.stubEnv("CLIENT_IP_HEADER", name);
    expect(getVisitorHeaders(new Headers(headers))).toEqual({});
  });

  it("goes along with every request to Supabase Auth", async () => {
    vi.stubEnv("CLIENT_IP_HEADER", "x-real-ip");
    fetchMock.mockImplementation(async () => Response.json({ id: "user-1" }));

    await createAuth([sessionCookie({ isExpired: false }).cookie], { "x-real-ip": "203.0.113.7" }).getUser();

    const headers = new Headers(fetchMock.mock.calls[0][1]?.headers);
    expect(headers.get("sb-forwarded-for")).toBe("203.0.113.7");
    expect(headers.get("apikey")).toBe("secret-key");
  });
});

describe("createDataClient", () => {
  it("sends the visitor's token and never the secret key", async () => {
    const { accessToken, cookie } = sessionCookie({ isExpired: false });
    fetchMock.mockImplementation(async () => Response.json([]));

    await createDataClient(createAuth([cookie])).from("games").select("id");

    const headers = new Headers(fetchMock.mock.calls[0][1]?.headers);
    expect(headers.get("authorization")).toBe(`Bearer ${accessToken}`);
    expect([...headers.values()].join()).not.toContain("secret-key");
  });

  it("has no more rights than a stranger without a session", async () => {
    fetchMock.mockImplementation(async () => Response.json([]));
    await createDataClient(createAuth([])).from("games").select("id");
    expect([...new Headers(fetchMock.mock.calls[0][1]?.headers).values()].join()).not.toContain("secret-key");
  });
});
