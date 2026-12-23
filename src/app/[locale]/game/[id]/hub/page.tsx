import { notFound } from "next/navigation";
import { GameHubWorkspace } from "@/components/gamehub/GameHubWorkspace";
import { canOpenGame } from "@/lib/dal/games";
import { gameIdSchema } from "@/lib/schemas/game";

interface GameHubPageProps {
  params: Promise<{ id: string }>;
}

export default async function GameHubPage({ params }: GameHubPageProps) {
  const { id } = await params;

  if (!gameIdSchema.safeParse(id).success || !(await canOpenGame(id))) {
    notFound();
  }

  return <GameHubWorkspace gameId={id} />;
}
