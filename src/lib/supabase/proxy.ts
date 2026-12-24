import type { NextRequest, NextResponse } from "next/server";
import { parseNextPath } from "@/lib/auth/next-path";
import { createSessionAuth, isAuthUnavailable, type SessionAuth } from "./session";

/** The only pages that open without a session. Every other page, also a new one, asks the visitor to sign in. */
const PUBLIC_PATHS = new Set(["/", "/login", "/privacy"]);

type VisitorState = "signed-in" | "signed-out" | "unknown";

/** Asks Supabase Auth who the visitor is, which also renews an expired session. */
async function getVisitorState(auth: SessionAuth): Promise<VisitorState> {
  const {
    data: { user },
    error,
  } = await auth.getUser();
  if (user) return "signed-in";
  return isAuthUnavailable(error) ? "unknown" : "signed-out";
}

/**
 * Early redirects, to spare the visitor a page that would send them away. Pages and actions check access themselves,
 * so a visitor who could not be recognised passes: the page then shows an error instead of the login form.
 */
function getRedirect({ nextUrl }: NextRequest, visitor: VisitorState): string | null {
  const { pathname, search, searchParams } = nextUrl;
  const path = pathname.replace(/^\/(?:en|es)(?=\/|$)/, "") || "/";

  if (visitor === "signed-out" && !PUBLIC_PATHS.has(path)) {
    return `/login?${new URLSearchParams({ next: pathname + search })}`;
  }
  if (visitor === "signed-in" && path === "/login") return parseNextPath(searchParams.get("next"));
  if (visitor === "signed-in" && path === "/") return "/lobby";
  return null;
}

/**
 * Renews the session and says where the visitor should go instead, if anywhere.
 * Call it before anything copies the request headers: it puts the renewed session in them for the page.
 */
export async function updateSession(request: NextRequest) {
  const saves: ((response: NextResponse) => void)[] = [];

  const auth = createSessionAuth(
    {
      getAll: () => request.cookies.getAll(),
      setAll(cookiesToSet, headers) {
        cookiesToSet.forEach(({ name, value }) => request.cookies.set(name, value));
        saves.push((response) => {
          cookiesToSet.forEach(({ name, value, options }) => response.cookies.set(name, value, options));
          // They keep shared caches from storing a response that carries someone's session.
          Object.entries(headers).forEach(([key, value]) => response.headers.set(key, value));
        });
      },
    },
    request.headers
  );

  const redirectPath = getRedirect(request, await getVisitorState(auth));
  const localePrefix = /^\/es(?=\/|$)/.test(request.nextUrl.pathname) ? "/es" : "";

  return {
    redirectTo: redirectPath === null ? null : new URL(`${localePrefix}${redirectPath}`, request.url),
    /** Every response must carry the renewed session: the old one stops working. */
    saveSession(response: NextResponse) {
      saves.forEach((save) => save(response));
      return response;
    },
  };
}
