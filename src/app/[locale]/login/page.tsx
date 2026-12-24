import type { Metadata } from "next";
import { getTranslations } from "next-intl/server";
import { LoginTerminal } from "@/components/auth/LoginTerminal";
import { parseNextPath } from "@/lib/auth/next-path";

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations("auth");
  return { title: t("metaTitle") };
}

function first(value: string | string[] | undefined): string | null {
  return (Array.isArray(value) ? value[0] : value) ?? null;
}

export default async function LoginPage({ searchParams }: PageProps<"/[locale]/login">) {
  const { next, error, mode } = await searchParams;

  return (
    <LoginTerminal
      nextPath={parseNextPath(first(next))}
      hasCallbackError={first(error) === "auth_callback_failed"}
      initialMode={first(mode) === "register" ? "register" : "signin"}
    />
  );
}
