import { getTranslations } from "next-intl/server";
import { AuthShell } from "@/components/auth/AuthShell";
import { ResetPasswordForm } from "@/components/auth/ResetPasswordForm";

export default async function Page({ params }: { params: Promise<{ locale: string }> }) {
  const { locale } = await params;
  const t = await getTranslations("auth.reset");
  return (
    <AuthShell locale={locale} title={t("title")} subtitle={t("subtitle")}>
      <ResetPasswordForm locale={locale} />
    </AuthShell>
  );
}
