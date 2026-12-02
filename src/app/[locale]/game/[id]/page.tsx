import { notFound } from "next/navigation";
import { hasLocale } from "next-intl";
import { setRequestLocale } from "next-intl/server";
import { routing } from "@/i18n/routing";
import { LiveArenaWorkspace } from "@/components/arena/LiveArenaWorkspace";

interface GamePageProps {
  params: Promise<{ locale: string; id: string }>;
  searchParams: Promise<{ phaseId?: string }>;
}

const UUID_REGEX =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export default async function GamePage({ params, searchParams }: GamePageProps) {
  const { locale, id } = await params;
  const { phaseId } = await searchParams;

  if (!hasLocale(routing.locales, locale) || !id || !UUID_REGEX.test(id)) {
    notFound();
  }

  setRequestLocale(locale);

  return <LiveArenaWorkspace gameId={id} initialPhaseId={phaseId} />;
}
