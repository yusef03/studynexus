import Link from "next/link";
import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { getTranslations } from "next-intl/server";
import { CalendarDays, GraduationCap, Route, ShieldCheck } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Logo } from "@/components/ui/Logo";
import { COOKIE } from "@/lib/session";

const PUNKTE = [
  { key: "plan", Icon: Route },
  { key: "grades", Icon: GraduationCap },
  { key: "calendar", Icon: CalendarDays },
  { key: "privacy", Icon: ShieldCheck },
] as const;

export default async function HomePage({ params }: { params: Promise<{ locale: string }> }) {
  const { locale } = await params;
  if ((await cookies()).has(COOKIE)) redirect(`/${locale}/dashboard`);
  const t = await getTranslations("home");

  return (
    <main className="mx-auto flex min-h-screen max-w-4xl flex-col items-center justify-center gap-10 px-4 py-16">
      <div className="space-y-6 text-center">
        <Logo className="mx-auto h-24 w-auto" />
        <h1 className="text-balance text-3xl font-bold tracking-tight sm:text-4xl">{t("headline")}</h1>
        <p className="mx-auto max-w-xl text-balance text-muted-foreground">{t("description")}</p>
        <div className="flex justify-center gap-3">
          <Button size="lg" asChild><Link href={`/${locale}/register`}>{t("cta.register")}</Link></Button>
          <Button size="lg" variant="outline" asChild><Link href={`/${locale}/login`}>{t("cta.login")}</Link></Button>
        </div>
      </div>
      <ul className="grid w-full gap-4 sm:grid-cols-2">
        {PUNKTE.map(({ key, Icon }) => (
          <li key={key} className="rounded-xl border bg-card shadow-sm p-5">
            <Icon className="h-5 w-5 text-primary" aria-hidden="true" />
            <h2 className="mt-3 font-semibold">{t(`features.${key}.title`)}</h2>
            <p className="mt-1 text-sm text-muted-foreground">{t(`features.${key}.text`)}</p>
          </li>
        ))}
      </ul>
    </main>
  );
}
