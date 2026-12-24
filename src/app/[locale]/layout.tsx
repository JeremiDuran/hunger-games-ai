import type { Metadata } from "next";
import { Cinzel, Rajdhani, Share_Tech_Mono, Inter } from "next/font/google";
import { NextIntlClientProvider } from "next-intl";
import { getLocale, getMessages } from "next-intl/server";
import { AppProviders } from "@/components/providers";
import { SkipLink } from "@/components/a11y/SkipLink";
import { getViewer } from "@/lib/dal/session";
import "../globals.css";

const cinzel = Cinzel({
  variable: "--font-cinzel",
  subsets: ["latin"],
  weight: ["400", "600", "700", "900"],
});

const rajdhani = Rajdhani({
  variable: "--font-rajdhani",
  subsets: ["latin"],
  weight: ["400", "500", "600", "700"],
});

const shareTechMono = Share_Tech_Mono({
  variable: "--font-share-tech-mono",
  subsets: ["latin"],
  weight: ["400"],
});

const inter = Inter({
  variable: "--font-inter",
  subsets: ["latin"],
});

export const metadata: Metadata = {
  title: "Hunger Games AI — Fan Simulation & Narrative Engine",
  description:
    "An AI-powered procedural Hunger Games narrative simulator and interactive orchestrator.",
};

interface LocaleLayoutProps {
  children: React.ReactNode;
}

export default async function LocaleLayout({ children }: LocaleLayoutProps) {
  // Validated in src/i18n/request.ts, which renders a 404 for unknown locales.
  const locale = await getLocale();
  // Reading the session also makes every page render per request, which the script nonce in proxy.ts needs.
  const [messages, viewer] = await Promise.all([getMessages(), getViewer()]);

  return (
    <html
      lang={locale}
      suppressHydrationWarning
      className={`${inter.variable} ${cinzel.variable} ${rajdhani.variable} ${shareTechMono.variable} h-full antialiased`}
    >
      <body className="min-h-full flex flex-col font-sans transition-colors duration-500">
        <NextIntlClientProvider messages={messages} locale={locale}>
          <SkipLink targetId="main-content" />
          <AppProviders viewer={viewer}>{children}</AppProviders>
        </NextIntlClientProvider>
      </body>
    </html>
  );
}
