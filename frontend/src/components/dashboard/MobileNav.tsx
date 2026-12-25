"use client";

import { useState } from "react";
import { Menu, X } from "lucide-react";
import { useTranslations } from "next-intl";
import { LogoZeichen } from "@/components/ui/Logo";
import { NavLinks } from "./NavLinks";

export function MobileNav({ locale, isAdmin }: { locale: string; isAdmin: boolean }) {
  const t = useTranslations("dashboard.nav");
  const [offen, setOffen] = useState(false);
  const schliessen = () => setOffen(false);

  return (
    <div className="md:hidden">
      <button type="button" onClick={() => setOffen(true)} aria-label={t("open")} aria-expanded={offen} className="-ml-2 p-2 text-muted-foreground hover:text-foreground">
        <Menu className="h-6 w-6" />
      </button>
      {offen && (
        <div className="fixed inset-0 z-50" onKeyDown={(e) => e.key === "Escape" && schliessen()}>
          <div className="absolute inset-0 bg-black/50" onClick={schliessen} aria-hidden="true" />
          <div className="relative flex h-full w-72 max-w-[80%] flex-col bg-background shadow-xl">
            <div className="flex h-14 items-center justify-between border-b px-6">
              <LogoZeichen className="h-7 w-7" />
              <button type="button" autoFocus onClick={schliessen} aria-label={t("close")} className="text-muted-foreground hover:text-foreground">
                <X className="h-5 w-5" />
              </button>
            </div>
            <NavLinks locale={locale} isAdmin={isAdmin} onNavigate={schliessen} />
          </div>
        </div>
      )}
    </div>
  );
}
