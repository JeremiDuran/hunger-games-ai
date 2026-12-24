import { SearchX } from "lucide-react";
import { useTranslations } from "next-intl";
import { buttonVariants } from "@/components/ui/button";
import { Link } from "@/i18n/navigation";
import { cn } from "@/lib/utils";

export default function NotFound() {
  const t = useTranslations("notFound");

  return (
    <main
      id="main-content"
      tabIndex={-1}
      className="flex min-h-dvh flex-col items-center justify-center gap-3 px-4 text-center outline-none"
    >
      <SearchX className="size-10 text-primary" aria-hidden="true" />
      <h1 className="text-xl font-serif font-bold uppercase tracking-wider">{t("title")}</h1>
      <p className="max-w-md text-sm font-mono text-muted-foreground">{t("body")}</p>
      <Link href="/" className={cn(buttonVariants(), "mt-2 min-h-11 px-4")}>
        {t("backHome")}
      </Link>
    </main>
  );
}
