import type { Metadata } from "next";
import { ArrowLeft } from "lucide-react";
import { getFormatter, getTranslations } from "next-intl/server";
import type { ReactNode } from "react";
import { SiteLayout } from "@/components/layout/SiteLayout";
import { LEGAL } from "@/config/legal";
import { Link } from "@/i18n/navigation";
import { SESSION_COOKIE_DAYS } from "@/lib/supabase/cookies";

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations("privacy");
  return { title: t("metaTitle") };
}

function Section({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section>
      <h2 className="text-lg font-serif font-bold uppercase tracking-wider">{title}</h2>
      <div className="mt-2 text-sm leading-relaxed text-foreground/90">{children}</div>
    </section>
  );
}

const item = (chunks: ReactNode) => <li className="ml-5 list-disc">{chunks}</li>;

export default async function PrivacyPage() {
  const [t, tDisclaimer, format] = await Promise.all([
    getTranslations("privacy"),
    getTranslations("disclaimer"),
    getFormatter(),
  ]);
  // They are personal details, so they come from the configuration and not from the public repository.
  const controller = process.env.PRIVACY_CONTROLLER_NAME;
  const contact = process.env.PRIVACY_CONTACT_EMAIL;

  return (
    <SiteLayout>
      <article className="flex max-w-3xl flex-col gap-8">
        <header>
          <Link
            href="/"
            className="inline-flex min-h-11 items-center gap-2 text-sm font-mono text-muted-foreground hover:text-foreground"
          >
            <ArrowLeft className="size-4" aria-hidden="true" />
            {t("backHome")}
          </Link>
          <h1 className="text-2xl sm:text-3xl font-serif font-bold tracking-wider uppercase">{t("title")}</h1>
          <p className="mt-1 text-sm font-mono text-muted-foreground">
            {t("updated", { date: format.dateTime(new Date(LEGAL.privacyUpdated), { dateStyle: "long", timeZone: "UTC" }) })}
          </p>
        </header>

        <Section title={t("sections.controller.title")}>
          {controller && contact ? (
            t("sections.controller.body", { controller, contact })
          ) : (
            <strong>{t("missingContact")}</strong>
          )}
        </Section>
        <Section title={t("sections.age.title")}>{t("sections.age.body", { age: LEGAL.minimumAge })}</Section>
        <Section title={t("sections.data.title")}>
          <ul>{t.rich("sections.data.body", { li: item })}</ul>
        </Section>
        <Section title={t("sections.realPeople.title")}>{t("sections.realPeople.body")}</Section>
        <Section title={t("sections.purpose.title")}>
          <ul>{t.rich("sections.purpose.body", { li: item })}</ul>
        </Section>
        <Section title={t("sections.ai.title")}>{t("sections.ai.body")}</Section>
        <Section title={t("sections.recipients.title")}>
          <ul>{t.rich("sections.recipients.body", { li: item })}</ul>
        </Section>
        <Section title={t("sections.retention.title")}>
          <ul>
            {t.rich("sections.retention.body", {
              li: item,
              trashDays: LEGAL.trashDays,
              guestDays: LEGAL.inactiveGuestDays,
              usageDays: LEGAL.usageRecordDays,
              sessionDays: SESSION_COOKIE_DAYS,
            })}
          </ul>
        </Section>
        <Section title={t("sections.cookies.title")}>
          <ul>{t.rich("sections.cookies.body", { li: item, sessionDays: SESSION_COOKIE_DAYS })}</ul>
        </Section>
        <Section title={t("sections.rights.title")}>
          {t.rich("sections.rights.body", {
            profile: (chunks) => (
              <Link href="/profile" className="text-primary underline underline-offset-4">
                {chunks}
              </Link>
            ),
          })}
        </Section>

        <Section title={t("legalTitle")}>
          <p>
            <strong>{tDisclaimer("fanProjectTitle")}</strong> {tDisclaimer("fanProjectText")}
          </p>
          <p className="mt-3">
            <strong>{tDisclaimer("ipTitle")}</strong> {tDisclaimer("ipText")}
          </p>
        </Section>
      </article>
    </SiteLayout>
  );
}
