import type { Metadata } from "next";
import { getTranslations } from "next-intl/server";
import { SiteLayout } from "@/components/layout/SiteLayout";

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations("presets");
  return { title: t("metaTitle") };
}

export default function PresetsLayout({ children }: { children: React.ReactNode }) {
  return <SiteLayout>{children}</SiteLayout>;
}
