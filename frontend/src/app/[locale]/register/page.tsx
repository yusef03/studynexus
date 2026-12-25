import { getTranslations } from "next-intl/server";
import { AuthShell } from "@/components/auth/AuthShell";
import { RegisterForm } from "@/components/auth/RegisterForm";

export default async function Page({ params }: { params: Promise<{ locale: string }> }) {
  const { locale } = await params;
  const t = await getTranslations("auth.register");
  return (
    <AuthShell locale={locale} title={t("title")} subtitle={t("subtitle")}>
      <RegisterForm locale={locale} />
    </AuthShell>
  );
}
