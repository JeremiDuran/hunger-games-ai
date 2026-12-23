import { CircleAlert, Info } from "lucide-react";
import { useTranslations } from "next-intl";
import type { SetupSource } from "@/types/setup";

/** Says where the values on screen come from, when they are not the user's own draft. */
export function SetupNotice({ source }: { source: SetupSource }) {
  const t = useTranslations("setup.source");
  const isMissing = source.type === "missing";
  const Icon = isMissing ? CircleAlert : Info;

  return (
    <p
      role={isMissing ? "alert" : undefined}
      className="flex items-start gap-2.5 clip-chamfer-sm border border-primary/40 bg-card/90 p-4 text-sm"
    >
      <Icon className="mt-0.5 size-4 shrink-0 text-primary" aria-hidden="true" />
      <span className="min-w-0 wrap-anywhere">
        {isMissing ? t("missing") : t(source.type, { name: source.name })}
      </span>
    </p>
  );
}
