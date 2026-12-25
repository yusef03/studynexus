import { redirect } from "next/navigation";
import { getTranslations } from "next-intl/server";
import { LogoutButton } from "@/components/auth/LogoutButton";
import { AppSidebar } from "@/components/dashboard/AppSidebar";
import { MobileNav } from "@/components/dashboard/MobileNav";
import { Hinweis } from "@/components/ui/feedback";
import { backendGet, sitzungstoken } from "@/lib/backend";
import { istAdmin } from "@/lib/session";

interface Props {
  children: React.ReactNode;
  params: Promise<{ locale: string }>;
}

export default async function DashboardLayout({ children, params }: Props) {
  const { locale } = await params;
  const token = await sitzungstoken(locale);
  const { status } = await backendGet("me/program", token);
  if (status === 401) redirect(`/${locale}/login`);
  if (status === 404) redirect(`/${locale}/dashboard/setup`);

  const t = await getTranslations("common");
  const isAdmin = istAdmin(token);
  return (
    <div className="flex min-h-screen bg-muted/30">
      <AppSidebar locale={locale} isAdmin={isAdmin} />
      <div className="flex min-w-0 flex-1 flex-col">
        <header className="flex h-14 items-center justify-between border-b bg-card px-4 sm:px-6">
          <MobileNav locale={locale} isAdmin={isAdmin} />
          <div className="ml-auto"><LogoutButton locale={locale} /></div>
        </header>
        <main className="mx-auto w-full max-w-7xl flex-1 space-y-6 p-4 sm:p-6 lg:p-8">
          {status === 0 && <Hinweis art="fehler">{t("networkError")}</Hinweis>}
          {children}
        </main>
      </div>
    </div>
  );
}
