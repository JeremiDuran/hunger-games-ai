"use client";

import { useLocale, useTranslations } from "next-intl";
import { FormMessage } from "@/components/auth/FormMessage";
import { PasswordField } from "@/components/auth/PasswordField";
import {
  AlertDialog,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
  AlertDialogTrigger,
} from "@/components/ui/alert-dialog";
import { Button } from "@/components/ui/button";
import { getPathname } from "@/i18n/navigation";
import { deleteAccount } from "@/lib/auth/actions";
import { useAuthForm } from "@/lib/auth/use-auth-form";
import { deleteAccountSchema } from "@/lib/schemas/auth";
import { clearSetupDrafts } from "@/lib/setup/draft-storage";

export function DeleteAccountSection({ isGuest }: { isGuest: boolean }) {
  const t = useTranslations("profile.delete");
  const locale = useLocale();
  const { status, setStatus, isPending, submit } = useAuthForm();

  const handleSubmit = (event: React.SubmitEvent<HTMLFormElement>) => {
    event.preventDefault();
    const password = new FormData(event.currentTarget).get("password");

    submit(deleteAccountSchema, { password: isGuest ? undefined : String(password ?? "") }, deleteAccount, () => {
      clearSetupDrafts();
      // A full page load, so nothing of the deleted account stays in memory.
      window.location.assign(getPathname({ href: "/", locale }));
    });
  };

  return (
    <AlertDialog onOpenChange={() => setStatus(null)}>
      <AlertDialogTrigger render={<Button variant="destructive" className="min-h-11 px-4" />}>
        {t(isGuest ? "guestCta" : "cta")}
      </AlertDialogTrigger>
      <AlertDialogContent>
        <form onSubmit={handleSubmit} noValidate className="grid gap-4">
          <AlertDialogHeader>
            <AlertDialogTitle>{t("confirmTitle")}</AlertDialogTitle>
            <AlertDialogDescription>{t("confirmDescription")}</AlertDialogDescription>
          </AlertDialogHeader>
          <FormMessage status={status} />
          {!isGuest && (
            <PasswordField
              id="delete-password"
              name="password"
              label={t("password")}
              autoComplete="current-password"
              aria-invalid={status?.type === "error"}
            />
          )}
          <AlertDialogFooter>
            <AlertDialogCancel className="min-h-11 px-4">{t("cancel")}</AlertDialogCancel>
            <Button type="submit" variant="destructive" disabled={isPending} className="min-h-11 px-4">
              {t("confirmCta")}
            </Button>
          </AlertDialogFooter>
        </form>
      </AlertDialogContent>
    </AlertDialog>
  );
}
