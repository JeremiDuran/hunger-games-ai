import { notFound } from "next/navigation";
import { LiveArenaWorkspace } from "@/components/arena/LiveArenaWorkspace";
import { canOpenGame } from "@/lib/dal/games";
import { requireUser } from "@/lib/dal/session";
import { gameIdSchema } from "@/lib/schemas/game";

interface GamePageProps {
  params: Promise<{ id: string }>;
  searchParams: Promise<{ phaseId?: string; replay?: string }>;
}

export default async function GamePage({ params, searchParams }: GamePageProps) {
  const { id } = await params;
  const { phaseId, replay } = await searchParams;

  if (!gameIdSchema.safeParse(id).success) notFound();
  await requireUser(`/game/${id}`);
  if (!(await canOpenGame(id))) notFound();

  return <LiveArenaWorkspace gameId={id} initialPhaseId={phaseId} isReplay={replay === "1"} />;
}
