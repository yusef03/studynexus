"use client";

import Link from "next/link";
import { useTranslations } from "next-intl";
import { LogoZeichen } from "@/components/ui/Logo";
import { useUserProgram } from "@/hooks/queries/study";
import { semesterLabel } from "@/lib/semesterUtils";
import { NavLinks } from "./NavLinks";

export function AppSidebar({ locale, isAdmin }: { locale: string; isAdmin: boolean }) {
  const t = useTranslations("dashboard.semester");
  const { data: program } = useUserProgram();

  return (
    <aside className="sticky top-0 hidden h-screen w-60 shrink-0 flex-col border-r bg-card md:flex">
      <div className="flex h-14 items-center border-b px-6">
        <Link href={`/${locale}/dashboard`} className="flex items-center gap-2 font-semibold"><LogoZeichen className="h-7 w-7" />StudyNexus</Link>
      </div>
      <NavLinks locale={locale} isAdmin={isAdmin} />
      {program && (
        <div className="border-t px-6 py-4">
          <p className="text-sm font-medium">{t("label", { n: program.fachsemester })}</p>
          <p className="text-xs text-muted-foreground">{semesterLabel(program.aktuelles_semester, locale)}</p>
        </div>
      )}
    </aside>
  );
}
