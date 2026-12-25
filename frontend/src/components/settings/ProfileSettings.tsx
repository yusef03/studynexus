"use client";

import Link from "next/link";
import { useLocale, useTranslations } from "next-intl";
import { ImportButton } from "@/components/import/ImportButton";
import { Button } from "@/components/ui/button";
import { useUserProgram } from "@/hooks/queries/study";
import { semesterLabel } from "@/lib/semesterUtils";
import type { User } from "@/types/user";
import { Bereich } from "./Bereich";

export function ProfileSettings({ user }: { user: User }) {
  const t = useTranslations("settings.profile");
  const locale = useLocale();
  const { data: program } = useUserProgram();
  const zeilen = [
    [t("fullName"), user.full_name],
    [t("email"), user.email],
    [t("program"), program && `${program.program.name} (${program.program.abschluss}), ${program.exam_regulation.version}`],
    [t("start"), program && t("startValue", { sem: semesterLabel(program.start_semester, locale), n: program.fachsemester })],
  ];
  return (
    <Bereich title={t("title")}>
      <dl className="divide-y text-sm">
        {zeilen.map(([name, wert]) => (
          <div key={name} className="flex flex-col gap-0.5 py-2 sm:flex-row sm:gap-4">
            <dt className="w-40 shrink-0 text-muted-foreground">{name}</dt>
            <dd className="min-w-0 break-words font-medium">{wert || "–"}</dd>
          </div>
        ))}
      </dl>
      <div className="mt-4 flex flex-wrap gap-2">
        <ImportButton />
        <Button variant="outline" asChild><Link href={`/${locale}/dashboard/setup?wechseln=1`}>{t("changeProgram")}</Link></Button>
      </div>
    </Bereich>
  );
}
