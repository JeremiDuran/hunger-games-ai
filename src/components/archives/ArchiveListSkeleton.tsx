import { useTranslations } from "next-intl";

const PLACEHOLDER_CARDS = 6;

export function ArchiveListSkeleton() {
  const t = useTranslations("archives");
  return (
    <div role="status">
      <span className="sr-only">{t("loading")}</span>
      <div aria-hidden="true" className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
        {Array.from({ length: PLACEHOLDER_CARDS }, (_, index) => (
          <div key={index} className="h-72 clip-chamfer-md border border-border/50 bg-card/70 animate-pulse" />
        ))}
      </div>
    </div>
  );
}
