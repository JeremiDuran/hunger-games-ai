import "server-only";

import type { Credits } from "@/lib/auth/viewer";
import type { createClient } from "@/lib/supabase/server";

/** The credits of the user that `supabase` acts for. */
export async function loadCredits(supabase: Awaited<ReturnType<typeof createClient>>): Promise<Credits> {
  const { data } = await supabase.rpc("get_my_credits").single().throwOnError();
  return {
    available: data.monthly + data.extra,
    monthly: data.monthly,
    extra: data.extra,
    monthlyAllowance: data.monthly_allowance,
    renewsOn: data.renews_on,
  };
}
