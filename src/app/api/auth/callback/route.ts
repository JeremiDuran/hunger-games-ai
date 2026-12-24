import { NextResponse, type NextRequest } from "next/server";
import { parseNextPath } from "@/lib/auth/next-path";
import { getSiteUrl } from "@/lib/site-url";
import { createAuthClient } from "@/lib/supabase/server";

/** The links in our emails end here. The one-time code works only in the browser that asked for the email. */
export async function GET(request: NextRequest) {
  const { searchParams } = request.nextUrl;
  const code = searchParams.get("code");

  if (code) {
    const auth = await createAuthClient();
    const { error } = await auth.exchangeCodeForSession(code);
    if (!error) return NextResponse.redirect(getSiteUrl(parseNextPath(searchParams.get("next"))));

    console.error("[auth-callback] Code exchange failed", { code: error.code, status: error.status });
  }
  return NextResponse.redirect(getSiteUrl("/login?error=auth_callback_failed"));
}
