import { useTranslations } from "next-intl";
import { LEGAL } from "@/config/legal";
import { Link } from "@/i18n/navigation";

/** What a visitor confirms by starting as a guest. Shown next to every button that creates a guest account. */
export function GuestNotice({ className }: { className?: string }) {
  const t = useTranslations("auth");

  return (
    <p className={`text-xs font-mono text-muted-foreground ${className ?? ""}`}>
      {t.rich("guestNotice", {
        age: LEGAL.minimumAge,
        privacy: (chunks) => (
          <Link href="/privacy" className="text-primary underline underline-offset-4">
            {chunks}
          </Link>
        ),
      })}
    </p>
  );
}
