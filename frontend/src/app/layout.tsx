import type { Metadata } from "next";
import { Inter } from "next/font/google";
import { cookies } from "next/headers";
import { getLocale, getTranslations } from "next-intl/server";
import { THEME_COOKIE, themeKlasse } from "@/lib/theme";
import "./globals.css";

const inter = Inter({ subsets: ["latin"] });

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations("home");
  return {
    title: { template: "%s | StudyNexus", default: "StudyNexus" },
    description: t("description"),
    manifest: "/manifest.json",
  };
}

export default async function RootLayout({ children }: { children: React.ReactNode }) {
  const theme = (await cookies()).get(THEME_COOKIE)?.value;
  return (
    <html lang={await getLocale()} className={themeKlasse(theme)}>
      <body className={inter.className}>{children}</body>
    </html>
  );
}
