"use client";

import { useRef } from "react";
import { useTranslations } from "next-intl";
import { FormMessage } from "@/components/auth/FormMessage";
import { NewPasswordFields, PasswordField } from "@/components/auth/PasswordField";
import { Button } from "@/components/ui/button";
import { changePassword } from "@/lib/auth/actions";
import { useAuthForm } from "@/lib/auth/use-auth-form";
import { changePasswordSchema } from "@/lib/schemas/auth";

interface ChangePasswordFormProps {
  /** False for someone who came from a recovery email. */
  asksCurrentPassword: boolean;
}

export function ChangePasswordForm({ asksCurrentPassword }: ChangePasswordFormProps) {
  const t = useTranslations("profile.password");
  const { status, isPending, submit } = useAuthForm();
  const formRef = useRef<HTMLFormElement>(null);
  const isInvalid = status?.type === "error";

  const handleSubmit = (event: React.SubmitEvent<HTMLFormElement>) => {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    const read = (name: string) => String(form.get(name) ?? "");

    submit(
      changePasswordSchema,
      {
        currentPassword: asksCurrentPassword ? read("currentPassword") : undefined,
        password: read("password"),
        confirmPassword: read("confirmPassword"),
      },
      changePassword,
      () => {
        formRef.current?.reset();
        return t("success");
      }
    );
  };

  return (
    <form ref={formRef} onSubmit={handleSubmit} noValidate className="flex flex-col gap-4">
      <FormMessage status={status} />
      {asksCurrentPassword && (
        <PasswordField
          id="current-password"
          name="currentPassword"
          label={t("current")}
          autoComplete="current-password"
          aria-invalid={isInvalid}
        />
      )}
      <NewPasswordFields invalid={isInvalid} />
      <Button type="submit" disabled={isPending} className="min-h-11 self-start px-4">
        {t("cta")}
      </Button>
    </form>
  );
}
