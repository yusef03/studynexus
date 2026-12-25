"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { ShieldCheck, type LucideIcon } from "lucide-react";
import { useTranslations } from "next-intl";
import { cn } from "@/lib/utils";
import { SEITEN } from "./navigation";

interface Props {
  locale: string;
  isAdmin: boolean;
  onNavigate?: () => void;
}

/** Die Einträge des Menüs, gleich für Seitenleiste und Handy. */
export function NavLinks({ locale, isAdmin, onNavigate }: Props) {
  const t = useTranslations("dashboard.nav");
  const pathname = usePathname();
  const basis = `/${locale}/dashboard`;

  const eintrag = (href: string, text: string, Icon: LucideIcon) => {
    const aktiv = pathname === href || (href !== basis && pathname.startsWith(`${href}/`));
    return (
      <Link
        key={href}
        href={href}
        onClick={onNavigate}
        aria-current={aktiv ? "page" : undefined}
        className={cn(
          "flex items-center gap-3 rounded-md px-3 py-2.5 text-sm font-medium transition-colors md:py-2",
          aktiv ? "bg-primary text-primary-foreground" : "text-muted-foreground hover:bg-muted hover:text-foreground",
        )}
      >
        <Icon className="h-4 w-4" aria-hidden="true" />
        {text}
      </Link>
    );
  };

  return (
    <nav className="flex-1 space-y-1 overflow-y-auto p-4" aria-label={t("label")}>
      {SEITEN.map(({ key, pfad, Icon }) => eintrag(basis + pfad, t(key), Icon))}
      {isAdmin && <div className="!mt-4 border-t pt-4">{eintrag(`/${locale}/admin`, t("admin"), ShieldCheck)}</div>}
    </nav>
  );
}
