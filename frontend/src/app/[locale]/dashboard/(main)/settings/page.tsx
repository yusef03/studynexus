import { redirect } from "next/navigation";
import { getTranslations } from "next-intl/server";
import { cookies } from "next/headers";
import { AppearanceSettings } from "@/components/settings/AppearanceSettings";
import { DeleteAccount } from "@/components/settings/DeleteAccount";
import { PasswordSettings } from "@/components/settings/PasswordSettings";
import { ProfileSettings } from "@/components/settings/ProfileSettings";
import { Seitenkopf } from "@/components/ui/feedback";
import { backendGet, sitzungstoken } from "@/lib/backend";
import { THEME_COOKIE, themeKlasse } from "@/lib/theme";
import type { User } from "@/types/user";

export default async function SettingsPage({ params }: { params: Promise<{ locale: string }> }) {
  const { locale } = await params;
  const { daten: user } = await backendGet<User>("me", await sitzungstoken(locale));
  if (!user) redirect(`/${locale}/login`);
  const t = await getTranslations("settings");
  const theme = themeKlasse((await cookies()).get(THEME_COOKIE)?.value) ?? "system";
  return (
    <div className="mx-auto max-w-2xl space-y-6">
      <Seitenkopf title={t("title")} description={t("description")} />
      <ProfileSettings user={user} />
      <AppearanceSettings theme={theme} />
      <PasswordSettings email={user.email} />
      <DeleteAccount locale={locale} />
    </div>
  );
}
