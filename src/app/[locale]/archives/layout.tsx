import type { Metadata } from "next";
import { getTranslations } from "next-intl/server";
import { ThemeSidePanel } from "@/components/disclaimer/ThemeSidePanel";
import { BackgroundConstellation } from "@/components/landing/backgrounds/BackgroundConstellation";
import { SiteHeader } from "@/components/layout/SiteHeader";

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations("archives");
  return { title: t("metaTitle") };
}

export default function ArchivesLayout({ children }: { children: React.ReactNode }) {
  return (
    <div className="min-h-dvh relative flex flex-col overflow-x-clip bg-background text-foreground transition-colors duration-500">
      <BackgroundConstellation />
      <ThemeSidePanel />
      <SiteHeader />
      <main
        id="main-content"
        tabIndex={-1}
        className="flex-1 w-full max-w-6xl mx-auto px-4 sm:px-6 pt-2 pb-12 z-20 outline-none"
      >
        {children}
      </main>
    </div>
  );
}
