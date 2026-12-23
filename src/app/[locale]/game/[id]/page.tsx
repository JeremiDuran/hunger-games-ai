import { notFound } from "next/navigation";
import { LiveArenaWorkspace } from "@/components/arena/LiveArenaWorkspace";

interface GamePageProps {
  params: Promise<{ id: string }>;
  searchParams: Promise<{ phaseId?: string; replay?: string }>;
}

const UUID_REGEX =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export default async function GamePage({ params, searchParams }: GamePageProps) {
  const { id } = await params;
  const { phaseId, replay } = await searchParams;

  if (!id || !UUID_REGEX.test(id)) {
    notFound();
  }

  return <LiveArenaWorkspace gameId={id} initialPhaseId={phaseId} isReplay={replay === "1"} />;
}
