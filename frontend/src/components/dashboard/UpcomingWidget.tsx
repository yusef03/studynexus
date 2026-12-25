"use client";

import Link from "next/link";
import { CalendarDays } from "lucide-react";
import { useLocale, useTranslations } from "next-intl";
import { WeekAgenda } from "@/components/schedule/WeekAgenda";
import { Laden } from "@/components/ui/feedback";
import { useKalender } from "@/hooks/queries/planer";
import { plusTage } from "@/lib/datum";
import { Karte } from "./Karte";

const TAGE = 7;

export function UpcomingWidget({ heute }: { heute: string }) {
  const t = useTranslations("dashboard.widgets.upcoming");
  const locale = useLocale();
  const { data } = useKalender(heute, plusTage(heute, TAGE - 1));
  return (
    <Karte Icon={CalendarDays} title={t("title")} aside={<Link href={`/${locale}/dashboard/schedule`} className="text-primary hover:underline">{t("all")}</Link>}>
      {data ? (
        <WeekAgenda von={heute} tage={TAGE} heute={heute} termine={data.termine.filter((x) => !x.versteckt)} leer={t("none")} />
      ) : (
        <Laden text={t("loading")} />
      )}
    </Karte>
  );
}
