import { getTranslations } from "next-intl/server";
import { AuthShell } from "@/components/auth/AuthShell";
import { LoginForm } from "@/components/auth/LoginForm";

interface Props {
  params: Promise<{ locale: string }>;
  searchParams: Promise<{ from?: string | string[] }>;
}

export default async function LoginPage({ params, searchParams }: Props) {
  const { locale } = await params;
  const { from } = await searchParams;
  const t = await getTranslations("auth.login");
  return (
    <AuthShell locale={locale} title={t("title")} subtitle={t("subtitle")}>
      <LoginForm locale={locale} redirectTo={typeof from === "string" ? from : undefined} />
    </AuthShell>
  );
}
