import { NextResponse, type NextRequest } from "next/server";
import createMiddleware from "next-intl/middleware";
import { routing } from "@/i18n/routing";
import { createContentSecurityPolicy } from "@/lib/content-security-policy";
import { updateSession } from "@/lib/supabase/proxy";

const intlMiddleware = createMiddleware(routing);

export default async function proxy(request: NextRequest) {
  const policy = createContentSecurityPolicy();
  request.headers.set("Content-Security-Policy", policy);

  const { redirectTo, saveSession } = await updateSession(request);

  // next-intl copies the request headers, so it runs after the policy and the renewed session are in them.
  const intlResponse = intlMiddleware(request);
  const isLocaleRedirect = intlResponse.headers.has("location");
  const response = redirectTo && !isLocaleRedirect ? NextResponse.redirect(redirectTo) : intlResponse;

  response.headers.set("Content-Security-Policy", policy);
  return saveSession(response);
}

export const config = {
  matcher: [
    // Everything except route handlers and the files of Next.js. A page without this proxy has no content security
    // policy, so paths are not left out by their ending: "/anything.png" is a page too. The app uses no files from
    // public/. The first one needs an exception here with its full path.
    "/((?!api/|_next/|favicon\\.ico$).*)",
  ],
};
