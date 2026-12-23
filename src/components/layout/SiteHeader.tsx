import { Shield } from "lucide-react";
import { AuthStatusBadge } from "@/components/auth/AuthStatusBadge";
import { Link } from "@/i18n/navigation";

export function SiteHeader() {
  return (
    // Extra space on the right until xl, where the fixed appearance button no longer covers the header.
    <header className="w-full max-w-6xl mx-auto pl-4 sm:pl-6 pr-20 xl:pr-6 py-6 flex items-center justify-between z-20">
      <Link
        href="/"
        className="inline-flex min-h-11 items-center gap-2 group focus:outline-none focus-visible:ring-2 focus-visible:ring-primary"
      >
        <span className="h-8 w-8 rounded-full bg-primary/10 border border-primary/40 flex items-center justify-center text-primary shadow-[0_0_10px_var(--theme-glow)] group-hover:scale-105 transition-transform">
          <Shield className="h-4 w-4" aria-hidden="true" />
        </span>
        <span className="sr-only sm:not-sr-only font-serif font-bold sm:text-base tracking-wider text-foreground uppercase">
          Hunger Games AI
        </span>
      </Link>

      <AuthStatusBadge />
    </header>
  );
}
