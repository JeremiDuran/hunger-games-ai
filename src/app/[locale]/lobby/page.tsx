import { ContinueGames } from "@/components/lobby/ContinueGames";
import { LobbyWorkspace } from "@/components/lobby/LobbyWorkspace";
import { requireUser } from "@/lib/dal/session";

export default async function LobbyPage() {
  await requireUser("/lobby");

  return (
    <LobbyWorkspace>
      <ContinueGames />
    </LobbyWorkspace>
  );
}
