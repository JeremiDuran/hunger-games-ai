import { ThemeSidePanel } from "@/components/disclaimer/ThemeSidePanel";
import { BackgroundConstellation } from "@/components/landing/backgrounds/BackgroundConstellation";
import { SiteFooter } from "./SiteFooter";
import { SiteHeader } from "./SiteHeader";

/** Frame of the pages where registered users manage what they saved. */
export function SiteLayout({ children }: { children: React.ReactNode }) {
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
      <SiteFooter />
    </div>
  );
}
