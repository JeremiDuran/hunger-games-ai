import type { NextRequest, NextResponse } from "next/server";
import { parseNextPath } from "@/lib/auth/next-path";
import { logError } from "@/lib/log-error";
import { createDataClient, createSessionAuth, type SessionAuth } from "./session";

interface Visitor {
  id: string;
  isGuest: boolean;
}

/** Unverified, so only good for deciding whether the token is out of date. */
function tokenSaysGuest(accessToken: string): boolean {
  const claims: { is_anonymous?: boolean } = JSON.parse(
    Buffer.from(accessToken.split(".")[1], "base64url").toString()
  );
  return claims.is_anonymous === true;
}

/** Asks Supabase Auth who the visitor is, which also renews an expired session. */
async function getVisitor(auth: SessionAuth): Promise<Visitor | null> {
  const {
    data: { user },
  } = await auth.getUser();
  if (!user) return null;

  // A guest can confirm their email on another device. Until it is renewed, the token here still says "guest",
  // and the database rules read the token.
  if (!user.is_anonymous) {
    const { data } = await auth.getSession();
    if (data.session && tokenSaysGuest(data.session.access_token)) await auth.refreshSession();
  }
  return { id: user.id, isGuest: user.is_anonymous ?? false };
}

async function getLandingPath(auth: SessionAuth, visitor: Visitor): Promise<string> {
  if (!visitor.isGuest) return "/lobby";

  const { data: game, error } = await createDataClient(auth)
    .from("games")
    .select("id")
    .eq("user_id", visitor.id)
    .is("deleted_at", null)
    .order("created_at", { ascending: false })
    .limit(1)
    .maybeSingle();

  if (error) logError("[proxy] Could not find the guest's game", error);
  return game ? `/game/${game.id}/hub` : "/setup";
}

/** Early redirects, to spare the visitor a page that would send them away. Pages and actions check access themselves. */
async function getRedirect(request: NextRequest, auth: SessionAuth, visitor: Visitor | null): Promise<string | null> {
  const { pathname, searchParams } = request.nextUrl;
  const path = pathname.replace(/^\/(?:en|es)(?=\/|$)/, "") || "/";
  const isUnder = (route: string) => path === route || path.startsWith(`${route}/`);

  const needsAccount = isUnder("/archives") || isUnder("/presets");
  if ((needsAccount && visitor?.isGuest !== false) || (isUnder("/profile") && !visitor)) {
    return `/login?${new URLSearchParams({ next: pathname })}`;
  }
  if (path === "/login" && visitor?.isGuest === false) return parseNextPath(searchParams.get("next"));
  if (path === "/" && visitor) return getLandingPath(auth, visitor);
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

  const visitor = await getVisitor(auth);
  const redirectPath = await getRedirect(request, auth, visitor);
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
