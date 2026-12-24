"use client";

import { useState, type ComponentProps } from "react";
import { Eye, EyeOff, Lock } from "lucide-react";
import { useTranslations } from "next-intl";
import { PASSWORD_MIN_LENGTH } from "@/lib/schemas/auth";
import { AuthField } from "./AuthField";

type PasswordFieldProps = Omit<ComponentProps<typeof AuthField>, "icon" | "action" | "type">;

export function PasswordField(props: PasswordFieldProps) {
  const t = useTranslations("auth");
  const [isVisible, setIsVisible] = useState(false);
  const Icon = isVisible ? EyeOff : Eye;

  return (
    <AuthField
      {...props}
      icon={Lock}
      type={isVisible ? "text" : "password"}
      required
      action={
        <button
          type="button"
          onClick={() => setIsVisible((prev) => !prev)}
          aria-label={isVisible ? t("hidePassword") : t("showPassword")}
          className="absolute inset-y-0 right-0 w-11 flex items-center justify-center text-muted-foreground hover:text-foreground transition-colors cursor-pointer"
        >
          <Icon className="h-4 w-4" aria-hidden="true" />
        </button>
      }
    />
  );
}

interface NewPasswordFieldsProps {
  /** Shared by every field of the form that can be wrong. */
  invalid?: boolean;
}

/** A new password, typed twice. The inputs are named `password` and `confirmPassword`. */
export function NewPasswordFields({ invalid }: NewPasswordFieldsProps) {
  const t = useTranslations("auth");

  return (
    <>
      <PasswordField
        id="new-password"
        name="password"
        label={t("newPasswordLabel")}
        hint={t("passwordHint", { min: PASSWORD_MIN_LENGTH })}
        minLength={PASSWORD_MIN_LENGTH}
        autoComplete="new-password"
        aria-invalid={invalid}
      />
      <PasswordField
        id="confirm-password"
        name="confirmPassword"
        label={t("confirmPasswordLabel")}
        autoComplete="new-password"
        aria-invalid={invalid}
      />
    </>
  );
}
