import { useTranslations } from "next-intl";
import { Link } from "@/i18n/navigation";

export function PrivacyLink() {
  const t = useTranslations("auth");

  return (
    <Link href="/privacy" className="inline-flex min-h-11 items-center underline underline-offset-4 hover:text-primary">
      {t("privacyLink")}
    </Link>
  );
}
