import Link from "next/link";
import { useLocale, useTranslations } from "next-intl";

export default function NotFound() {
  const t = useTranslations("notFound");
  return (
    <main className="flex min-h-screen flex-col items-center justify-center gap-3 px-4 text-center">
      <h1 className="text-4xl font-bold">404</h1>
      <p className="text-muted-foreground">{t("text")}</p>
      <Link href={`/${useLocale()}`} className="text-sm text-primary hover:underline">{t("home")}</Link>
    </main>
  );
}
