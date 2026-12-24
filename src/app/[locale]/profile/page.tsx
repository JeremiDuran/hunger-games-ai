import type { Metadata } from "next";
import { ArrowLeft, Download } from "lucide-react";
import { getTranslations } from "next-intl/server";
import { SiteLayout } from "@/components/layout/SiteLayout";
import { ChangePasswordForm } from "@/components/profile/ChangePasswordForm";
import { DeleteAccountSection } from "@/components/profile/DeleteAccountSection";
import { ProfileSection } from "@/components/profile/ProfileSection";
import { buttonVariants } from "@/components/ui/button";
import { DAILY_EXPORT_LIMIT } from "@/config/limits";
import { Link } from "@/i18n/navigation";
import { cameFromEmailLink } from "@/lib/auth/credentials";
import { getViewer, requireUser } from "@/lib/dal/session";
import { cn } from "@/lib/utils";

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations("profile");
  return { title: t("metaTitle") };
}

export default async function ProfilePage() {
  const user = await requireUser("/profile");
  const [t, viewer, isRecovering] = await Promise.all([getTranslations("profile"), getViewer(), cameFromEmailLink()]);

  return (
    <SiteLayout>
      <div className="flex max-w-2xl flex-col gap-6">
        <div>
          <Link
            href="/lobby"
            className="inline-flex min-h-11 items-center gap-2 text-sm font-mono text-muted-foreground hover:text-foreground"
          >
            <ArrowLeft className="size-4" aria-hidden="true" />
            {t("backToLobby")}
          </Link>
          <h1 className="text-2xl sm:text-3xl font-serif font-bold tracking-wider uppercase">{t("title")}</h1>
          <p className="mt-1 text-sm font-mono text-muted-foreground">
            {t(user.isAnonymous ? "guestSubtitle" : "subtitle")}
          </p>
        </div>

        {user.isAnonymous ? (
          <Link href="/login" className={cn(buttonVariants(), "min-h-11 self-start px-4")}>
            {t("guestRegister")}
          </Link>
        ) : (
          <>
            <ProfileSection title={t("account.title")}>
              <dl className="grid gap-x-6 gap-y-2 text-sm font-mono sm:grid-cols-[auto_1fr]">
                <dt className="text-muted-foreground">{t("account.username")}</dt>
                <dd className="break-words">{viewer?.username ?? "—"}</dd>
                <dt className="text-muted-foreground">{t("account.email")}</dt>
                <dd className="break-all">{user.email}</dd>
              </dl>
            </ProfileSection>

            <ProfileSection title={t("password.title")} description={t("password.description")}>
              <ChangePasswordForm asksCurrentPassword={!isRecovering} />
            </ProfileSection>
          </>
        )}

        <ProfileSection title={t("export.title")} description={t("export.description", { limit: DAILY_EXPORT_LIMIT })}>
          {/* A plain link: the browser saves the file without loading it into the page. */}
          <a href="/api/account/export" download className={cn(buttonVariants({ variant: "outline" }), "min-h-11 px-4")}>
            <Download aria-hidden="true" />
            {t("export.cta")}
          </a>
        </ProfileSection>

        <ProfileSection
          title={t(user.isAnonymous ? "delete.guestTitle" : "delete.title")}
          description={t(user.isAnonymous ? "delete.guestDescription" : "delete.description")}
        >
          <DeleteAccountSection isGuest={user.isAnonymous} />
        </ProfileSection>
      </div>
    </SiteLayout>
  );
}
