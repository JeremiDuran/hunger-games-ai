import { useFormatter, useTranslations } from "next-intl";
import { NARRATORS } from "@/config/narrators";
import type { Credits } from "@/lib/auth/viewer";
import { ProfileSection } from "./ProfileSection";

export function CreditsSection({ credits }: { credits: Credits | null }) {
  const t = useTranslations("profile.credits");
  const format = useFormatter();

  return (
    <ProfileSection
      title={t("title")}
      description={t("description", { standard: NARRATORS.standard.credits, premium: NARRATORS.premium.credits })}
    >
      {credits ? (
        <dl className="grid gap-x-6 gap-y-2 text-sm font-mono sm:grid-cols-[auto_1fr]">
          <dt className="text-muted-foreground">{t("monthly")}</dt>
          <dd>{t("monthlyValue", { count: credits.monthly, allowance: credits.monthlyAllowance })}</dd>
          <dt className="text-muted-foreground">{t("renewal")}</dt>
          <dd>{format.dateTime(new Date(credits.renewsOn), { dateStyle: "long", timeZone: "UTC" })}</dd>
          {credits.extra > 0 && (
            <>
              <dt className="text-muted-foreground">{t("extra")}</dt>
              <dd>{t("extraValue", { count: credits.extra })}</dd>
            </>
          )}
        </dl>
      ) : (
        <p className="text-sm font-mono text-muted-foreground">{t("loadError")}</p>
      )}
    </ProfileSection>
  );
}
