import { useTranslations } from "next-intl";
import { LEGAL } from "@/config/legal";
import { Link } from "@/i18n/navigation";

/** What a visitor confirms by creating an account. Show it next to every button that does so. */
export function AuthNotice() {
  const t = useTranslations("auth");

  return (
    <p className="text-xs font-mono text-muted-foreground">
      {t.rich("registerNotice", {
        age: LEGAL.minimumAge,
        privacy: (chunks) => (
          <Link href="/privacy" className="text-primary underline underline-offset-4">
            {chunks}
          </Link>
        ),
      })}
    </p>
  );
}
