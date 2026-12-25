import { AdminMobileHeader } from "@/components/admin/AdminMobileHeader";
import { AdminSessionBanner } from "@/components/admin/AdminSessionBanner";
import { AdminSidebar } from "@/components/admin/AdminSidebar";
import { backendGet, sitzungstoken } from "@/lib/backend";
import type { User } from "@/types/user";

interface Props {
  children: React.ReactNode;
  params: Promise<{ locale: string }>;
}

export default async function AdminLayout({ children, params }: Props) {
  const { locale } = await params;
  const { daten: admin } = await backendGet<User>("admin/me", await sitzungstoken(locale));
  const adminName = admin?.full_name ?? admin?.email;

  return (
    <div className="flex min-h-screen bg-background">
      <AdminSidebar locale={locale} adminName={adminName} />
      <div className="flex min-w-0 flex-1 flex-col">
        <AdminMobileHeader locale={locale} adminName={adminName} />
        <AdminSessionBanner locale={locale} />
        <main className="flex-1 overflow-y-auto">{children}</main>
      </div>
    </div>
  );
}
