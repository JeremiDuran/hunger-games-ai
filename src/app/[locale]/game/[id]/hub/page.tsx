import { notFound } from "next/navigation";
import { GameHubWorkspace } from "@/components/gamehub/GameHubWorkspace";

interface GameHubPageProps {
  params: Promise<{ id: string }>;
}

const UUID_REGEX =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export default async function GameHubPage({ params }: GameHubPageProps) {
  const { id } = await params;

  if (!id || !UUID_REGEX.test(id)) {
    notFound();
  }

  return <GameHubWorkspace gameId={id} />;
}
