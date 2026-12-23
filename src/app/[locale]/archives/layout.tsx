import type { Metadata } from "next";
import { getTranslations } from "next-intl/server";
import { SiteLayout } from "@/components/layout/SiteLayout";

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations("archives");
  return { title: t("metaTitle") };
}

export default function ArchivesLayout({ children }: { children: React.ReactNode }) {
  return <SiteLayout>{children}</SiteLayout>;
}
