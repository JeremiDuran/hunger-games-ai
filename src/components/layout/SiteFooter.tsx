import { useTranslations } from "next-intl";
import { PrivacyLink } from "./PrivacyLink";

export function SiteFooter() {
  const t = useTranslations("auth");

  return (
    <footer className="w-full text-center text-xs font-mono text-muted-foreground py-4 px-4 z-20 border-t border-border/40 bg-background/60 backdrop-blur-xs">
      <p>{t("footerNotice")}</p>
      <PrivacyLink />
    </footer>
  );
}
