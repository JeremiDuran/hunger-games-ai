import { z } from "zod";
import { SetupWorkspace } from "@/components/setup/SetupWorkspace";
import { loadGameSetup } from "@/lib/dal/games";
import { listPresets, loadPreset } from "@/lib/dal/presets";
import { requireUser } from "@/lib/dal/session";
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
async function loadSource({ from, preset: presetId }: SetupParams): Promise<SetupSource | undefined> {
  if (from) {
    const game = await loadGameSetup(from);
    return game ? { type: "rematch", gameId: from, name: game.title, draft: game.draft } : { type: "missing" };
  }
  if (presetId) {
    const preset = await loadPreset(presetId);
    return preset ? { type: "preset", ...preset } : { type: "missing" };
  }
}

export default async function SetupPage({ searchParams }: PageProps<"/[locale]/setup">) {
  await requireUser("/setup");
  const setupParams = searchParamsSchema.parse(await searchParams);
  const [source, savedPresets] = await Promise.all([loadSource(setupParams), listPresets()]);

  // A new key starts the wizard again when another game or preset is opened.
  return (
    <SetupWorkspace
      key={setupParams.from ?? setupParams.preset ?? "draft"}
      source={source}
      savedPresets={savedPresets}
    />
  );
}
