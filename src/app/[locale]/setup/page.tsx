import { z } from "zod";
import { SetupWorkspace } from "@/components/setup/SetupWorkspace";
import { loadGameSetup } from "@/lib/dal/games";
import { listPresets, loadPreset } from "@/lib/dal/presets";
import { getCurrentUser } from "@/lib/dal/session";
import { gameIdSchema } from "@/lib/schemas/game";
import { presetIdSchema } from "@/lib/schemas/presets";
import type { SetupSource } from "@/types/setup";

/** Bad values are ignored, so an edited link opens a normal setup. */
const searchParamsSchema = z.object({
  from: gameIdSchema.optional().catch(undefined),
  preset: presetIdSchema.optional().catch(undefined),
});

type SetupParams = z.infer<typeof searchParamsSchema>;

/** The saved game or preset to start from. Undefined means the user's own draft. */
async function loadSource({ from, preset: presetId }: SetupParams, isPermanent: boolean): Promise<SetupSource | undefined> {
  if (from) {
    const game = await loadGameSetup(from);
    return game ? { type: "rematch", gameId: from, name: game.title, draft: game.draft } : { type: "missing" };
  }
  if (presetId) {
    const preset = isPermanent ? await loadPreset(presetId) : null;
    return preset ? { type: "preset", ...preset } : { type: "missing" };
  }
}

export default async function SetupPage({ searchParams }: PageProps<"/[locale]/setup">) {
  const [user, params] = await Promise.all([getCurrentUser(), searchParams]);
  const setupParams = searchParamsSchema.parse(params);
  const isPermanent = Boolean(user && !user.isAnonymous);

  const [source, savedPresets] = await Promise.all([
    loadSource(setupParams, isPermanent),
    isPermanent ? listPresets() : null,
  ]);

  // A new key starts the wizard again when another game or preset is opened.
  return (
    <SetupWorkspace
      key={setupParams.from ?? setupParams.preset ?? "draft"}
      source={source}
      savedPresets={savedPresets}
    />
  );
}
