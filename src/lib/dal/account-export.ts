import "server-only";

import { DAILY_EXPORT_LIMIT } from "@/config/limits";
import { createAdminClient } from "@/lib/supabase/admin";
import { createClient } from "@/lib/supabase/server";
import type { CurrentUser } from "./session";

async function loadGame(supabase: Awaited<ReturnType<typeof createClient>>, gameId: string) {
  const { data } = await supabase
    .from("games")
    .select("*, tributes!tributes_game_id_fkey(*), game_alliances(*), game_phases(*, game_phase_events(*))")
    .eq("id", gameId)
    .maybeSingle()
    .throwOnError();
  return data;
}

/** Records an export and returns true, or returns false when the user has made too many today. */
export async function claimExport(userId: string): Promise<boolean> {
  const { data } = await createAdminClient()
    .rpc("claim_account_export", { p_user_id: userId, p_daily: DAILY_EXPORT_LIMIT })
    .throwOnError();
  return data;
}

/**
 * Everything the app stores about its user, as the text of one JSON file. Games are read one at a time, because an
 * account can hold a hundred of them. Row Level Security limits these reads to the user's own rows. Only the records
 * of the server (sign-ins and usage) need the admin client, and `get_account_records` returns those of one user.
 */
export async function* exportAccount(user: CurrentUser): AsyncGenerator<string> {
  const supabase = await createClient();
  const [records, profile, presets, games] = await Promise.all([
    createAdminClient().rpc("get_account_records", { p_user_id: user.id }).throwOnError(),
    supabase.from("profiles").select("*").eq("id", user.id).maybeSingle().throwOnError(),
    supabase.from("user_presets").select("*").order("created_at").throwOnError(),
    supabase.from("games").select("id").order("created_at").throwOnError(),
  ]);

  const account = {
    exportedAt: new Date().toISOString(),
    account: { id: user.id, email: user.email, pendingEmail: user.pendingEmail, isGuest: user.isAnonymous },
    serverRecords: records.data,
    profile: profile.data,
    presets: presets.data,
  };
  yield `${JSON.stringify(account).slice(0, -1)},"games":[`;

  let separator = "";
  for (const { id } of games.data) {
    const game = await loadGame(supabase, id);
    // It can have been deleted in the meantime.
    if (!game) continue;
    yield `${separator}${JSON.stringify(game)}`;
    separator = ",";
  }
  yield "]}";
}
