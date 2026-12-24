import { describe, expect, it } from "vitest";
import {
  changePasswordSchema,
  emailSchema,
  getAuthFieldError,
  passwordSchema,
  registerSchema,
  signInSchema,
  usernameSchema,
} from "../auth";

function firstError(schema: { safeParse: typeof registerSchema.safeParse }, value: unknown) {
  const result = schema.safeParse(value);
  return result.success ? null : getAuthFieldError(result.error);
}

describe("passwordSchema", () => {
  it.each(["correct horse battery", "密码密码密码密码密码密码", "a".repeat(72)])("accepts %j", (password) => {
    expect(passwordSchema.safeParse(password).success).toBe(true);
  });

  it.each([
    ["elevenchars", "passwordTooShort"],
    ["Panem12!", "passwordTooShort"],
    ["a".repeat(73), "passwordTooLong"],
    // 25 characters, but 75 bytes: the hash would silently ignore the end.
    ["密".repeat(25), "passwordTooLong"],
  ])("refuses %j", (password, error) => {
    const result = passwordSchema.safeParse(password);
    expect(result.error && getAuthFieldError(result.error)).toBe(error);
  });
});

describe("emailSchema", () => {
  it("trims and lowercases the address", () => {
    expect(emailSchema.parse("  Gamemaker@Capitol.Panem ")).toBe("gamemaker@capitol.panem");
  });

  it.each(["", "not-an-email", "a@b", `${"a".repeat(250)}@x.example`])("refuses %j", (email) => {
    expect(emailSchema.safeParse(email).success).toBe(false);
  });
});

describe("usernameSchema", () => {
  it.each(["Seneca", "Effie_T-1", "Señor Snow", "雪雪雪"])("accepts %j", (username) => {
    expect(usernameSchema.parse(username)).toBe(username);
  });

  it.each(["ab", "a".repeat(31), "<script>", "name@example.com", "tab\tname"])("refuses %j", (username) => {
    expect(usernameSchema.safeParse(username).success).toBe(false);
  });
});

describe("forms", () => {
  const registration = {
    username: "Seneca",
    email: "seneca@capitol.example",
    password: "correct horse battery",
    confirmPassword: "correct horse battery",
  };

  it("accepts a complete registration", () => {
    expect(registerSchema.safeParse(registration).success).toBe(true);
  });

  it.each([
    [{ confirmPassword: "something else 12" }, "passwordMismatch"],
    [{ username: "" }, "usernameInvalid"],
    [{ email: "seneca" }, "emailInvalid"],
  ])("explains what is wrong with %j", (change, error) => {
    expect(firstError(registerSchema, { ...registration, ...change })).toBe(error);
  });

  it("lets people sign in with a password from before the current rules", () => {
    expect(signInSchema.safeParse({ email: "a@b.example", password: "short" }).success).toBe(true);
  });

  it("asks for the current password only when it is given", () => {
    const passwords = { password: registration.password, confirmPassword: registration.confirmPassword };
    expect(changePasswordSchema.safeParse(passwords).success).toBe(true);
    expect(changePasswordSchema.safeParse({ ...passwords, currentPassword: "" }).success).toBe(false);
  });
});
