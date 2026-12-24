import { z } from "zod";

export const PASSWORD_MIN_LENGTH = 12;
/** The password hash of Supabase Auth reads 72 bytes and refuses longer passwords. */
export const PASSWORD_MAX_BYTES = 72;

const USERNAME_PATTERN = /^[\p{L}\p{N}_ -]+$/u;

/** Issue messages are the keys of `auth.messages`, so that every form can translate them. */
export const AUTH_FIELD_ERRORS = [
  "emailInvalid",
  "usernameInvalid",
  "passwordRequired",
  "passwordTooShort",
  "passwordTooLong",
  "passwordMismatch",
] as const;
export type AuthFieldError = (typeof AUTH_FIELD_ERRORS)[number];

function message(error: AuthFieldError) {
  return { error };
}

/** The first problem of a form, or null for one that has no translation. */
export function getAuthFieldError(error: z.ZodError): AuthFieldError | null {
  return AUTH_FIELD_ERRORS.find((key) => key === error.issues[0]?.message) ?? null;
}

/** Length is what makes a password strong, so there are no rules about which characters to use. */
export const passwordSchema = z
  .string()
  .min(PASSWORD_MIN_LENGTH, message("passwordTooShort"))
  .refine((password) => new TextEncoder().encode(password).length <= PASSWORD_MAX_BYTES, message("passwordTooLong"));

export const emailSchema = z
  .string()
  .trim()
  .toLowerCase()
  .max(254, message("emailInvalid"))
  .pipe(z.email(message("emailInvalid")));

export const usernameSchema = z
  .string()
  .trim()
  .min(3, message("usernameInvalid"))
  .max(30, message("usernameInvalid"))
  .regex(USERNAME_PATTERN, message("usernameInvalid"));

/** Not checked against the current rules: it may have been chosen before they changed. */
const existingPasswordSchema = z.string().min(1, message("passwordRequired")).max(1024, message("passwordTooLong"));

export const signInSchema = z.object({ email: emailSchema, password: existingPasswordSchema });
export type SignInInput = z.input<typeof signInSchema>;

const newPasswordShape = { password: passwordSchema, confirmPassword: z.string() };

function passwordsMatch({ password, confirmPassword }: { password: string; confirmPassword: string }) {
  return password === confirmPassword;
}
const mismatch = { ...message("passwordMismatch"), path: ["confirmPassword"] };

export const registerSchema = z
  .object({ username: usernameSchema, email: emailSchema, ...newPasswordShape })
  .refine(passwordsMatch, mismatch);
export type RegisterInput = z.input<typeof registerSchema>;

export const passwordResetSchema = z.object({ email: emailSchema });
export type PasswordResetInput = z.input<typeof passwordResetSchema>;

export const changePasswordSchema = z
  .object({
    /** Left out by someone who came from a recovery email, because they do not know it. */
    currentPassword: existingPasswordSchema.optional(),
    ...newPasswordShape,
  })
  .refine(passwordsMatch, mismatch);
export type ChangePasswordInput = z.input<typeof changePasswordSchema>;

export const deleteAccountSchema = z.object({
  /** Guests have no password. */
  password: existingPasswordSchema.optional(),
});
export type DeleteAccountInput = z.input<typeof deleteAccountSchema>;
