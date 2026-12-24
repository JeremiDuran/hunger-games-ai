"use client";

import { useLocale, useTranslations } from "next-intl";
import { getPathname } from "@/i18n/navigation";
import { clearSetupDrafts } from "@/lib/setup/draft-storage";
import { useServerAction } from "@/lib/use-server-action";
import { signOut } from "./actions";

export function useSignOut() {
  const t = useTranslations("auth.messages");
  const locale = useLocale();
  const { isPending, run } = useServerAction(() => t("signOutFailed"));

  const leave = () => {
    clearSetupDrafts();
    // A full page load also clears the drafts and games that are still in memory.
    window.location.assign(getPathname({ href: "/", locale }));
  };
  return { isSigningOut: isPending, signOut: () => run(signOut, leave) };
}
