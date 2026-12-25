"use client";

import { useState } from "react";
import { usePathname, useRouter } from "next/navigation";
import { useLocale, useTranslations } from "next-intl";
import { Label } from "@/components/ui/label";
import { Select } from "@/components/ui/select";
import { routing } from "@/i18n/routing";
import { THEME_COOKIE, THEMES, themeKlasse, type Theme } from "@/lib/theme";
import { Bereich } from "./Bereich";

const EIN_JAHR = 60 * 60 * 24 * 365;

export function AppearanceSettings({ theme }: { theme: Theme }) {
  const t = useTranslations("settings.appearance");
  const locale = useLocale();
  const router = useRouter();
  const pathname = usePathname();
  const [gewaehlt, setGewaehlt] = useState(theme);

  const waehleTheme = (neu: Theme) => {
    setGewaehlt(neu);
    document.cookie = `${THEME_COOKIE}=${neu}; path=/; max-age=${EIN_JAHR}; samesite=lax`;
    document.documentElement.classList.remove("light", "dark");
    const klasse = themeKlasse(neu);
    if (klasse) document.documentElement.classList.add(klasse);
  };

  return (
    <Bereich title={t("title")}>
      <div className="grid gap-4 sm:grid-cols-2">
        <div className="space-y-1.5">
          <Label htmlFor="settings-language">{t("language")}</Label>
          <Select id="settings-language" value={locale} onChange={(e) => router.push(pathname.replace(`/${locale}`, `/${e.target.value}`))}>
            {routing.locales.map((l) => <option key={l} value={l}>{new Intl.DisplayNames([l], { type: "language" }).of(l)}</option>)}
          </Select>
        </div>
        <div className="space-y-1.5">
          <Label htmlFor="settings-theme">{t("theme")}</Label>
          <Select id="settings-theme" value={gewaehlt} onChange={(e) => waehleTheme(e.target.value as Theme)}>
            {THEMES.map((x) => <option key={x} value={x}>{t(`themes.${x}`)}</option>)}
          </Select>
        </div>
      </div>
    </Bereich>
  );
}
