import { ArrowLeft } from "lucide-react";
import { getTranslations } from "next-intl/server";
import { PresetList } from "@/components/presets/PresetList";
import { buttonVariants } from "@/components/ui/button";
import { Link } from "@/i18n/navigation";
import { listPresets } from "@/lib/dal/presets";
import { requirePermanentUser } from "@/lib/dal/session";
import { cn } from "@/lib/utils";

export default async function PresetsPage() {
  await requirePermanentUser("/presets");
  const [t, presets] = await Promise.all([getTranslations("presets"), listPresets()]);

  return (
    <div className="flex flex-col gap-6">
      <div>
        <Link
          href="/lobby"
          className="inline-flex min-h-11 items-center gap-2 text-sm font-mono text-muted-foreground hover:text-foreground"
        >
          <ArrowLeft className="size-4" aria-hidden="true" />
          {t("backToLobby")}
        </Link>
        <h1 className="text-2xl sm:text-3xl font-serif font-bold tracking-wider uppercase">{t("title")}</h1>
        <p className="mt-1 text-sm font-mono text-muted-foreground">{t("subtitle")}</p>
      </div>

      <PresetList
        presets={presets}
        emptyState={
          <div className="flex flex-col items-center gap-3 clip-chamfer-md border border-border/60 bg-card/80 px-6 py-16 text-center">
            <h3 className="text-lg font-serif font-bold uppercase tracking-wider">{t("empty.title")}</h3>
            <p className="text-sm font-mono text-muted-foreground">{t("empty.body")}</p>
            <Link href="/setup" className={cn(buttonVariants(), "mt-2 min-h-11 px-4")}>
              {t("empty.cta")}
            </Link>
          </div>
        }
      />
    </div>
  );
}
