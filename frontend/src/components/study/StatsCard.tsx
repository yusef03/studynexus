"use client";

import { useLocale, useTranslations } from "next-intl";
import { Laden } from "@/components/ui/feedback";
import { usePlan, useUserStats } from "@/hooks/queries/study";
import { formatNote, localText } from "@/lib/regelwerk";
import { semesterLabel } from "@/lib/semesterUtils";

export function StatsCard() {
  const t = useTranslations("dashboard.stats");
  const locale = useLocale();
  const { data: stats, isLoading: loading, isError } = useUserStats();
  const { data: plan } = usePlan();

  if (loading) return <div className="rounded-xl border bg-card shadow-sm px-6"><Laden text={t("loading")} /></div>;

  if (isError || !stats) {
    return (
      <div className="rounded-xl border bg-card shadow-sm p-6 text-sm text-destructive">
        {t("loadError")}
      </div>
    );
  }

  const fortschritt = `${t("progress")}: ${stats.fortschritt_prozent.toLocaleString(locale, { maximumFractionDigits: 1 })} %`;
  const progressWidth = `${Math.min(stats.fortschritt_prozent, 100).toFixed(1)}%`;

  return (
    <div className="rounded-xl border bg-card shadow-sm p-6">
      <div className="grid grid-cols-2 gap-6 sm:grid-cols-3 lg:grid-cols-5">
        {/* GPA */}
        <div className="flex flex-col gap-1">
          <span className="text-xs text-muted-foreground">{t("gpa")}</span>
          <span className="text-3xl font-bold tracking-tight">
            {stats.gpa !== null ? formatNote(stats.gpa, locale) : t("noGpa")}
          </span>
          {stats.praedikat && (
            <span className="text-xs text-muted-foreground">
              {localText(stats.praedikat, locale)}
              {stats.auszeichnung && ` · ${t("distinction")}`}
              {stats.gpa_genau !== null && stats.gpa_genau !== stats.gpa && ` · ${t("exact", { value: formatNote(stats.gpa_genau, locale) })}`}
            </span>
          )}
        </div>

        {/* ECTS */}
        <div className="flex flex-col gap-1">
          <span className="text-xs text-muted-foreground">{t("ects")}</span>
          <span className="text-3xl font-bold tracking-tight">
            {stats.erreichte_ects}
            <span className="ml-1 text-sm font-normal text-muted-foreground">
              {t("of")} {stats.gesamt_ects}
            </span>
          </span>
          {stats.zusatz_ects > 0 && (
            <span className="text-xs text-muted-foreground">{t("extraEcts", { n: stats.zusatz_ects })}</span>
          )}
        </div>

        {/* Voraussichtlicher Abschluss */}
        <div className="col-span-2 flex flex-col gap-1 sm:col-span-1">
          <span className="text-xs text-muted-foreground">{t("graduation")}</span>
          <span className="text-xl font-bold tracking-tight sm:mt-1.5">
            {plan?.abschluss_semester ? semesterLabel(plan.abschluss_semester, locale) : t("noGpa")}
          </span>
          {plan?.abschluss_fachsemester && (
            <span className="text-xs text-muted-foreground">{t("graduationSemester", { n: plan.abschluss_fachsemester })}</span>
          )}
        </div>

        {/* Progress + counts */}
        <div className="col-span-2 flex flex-col justify-center gap-2 sm:col-span-3 lg:col-span-2">
          <div className="flex justify-between text-sm">
            <span className="text-green-600 dark:text-green-400">
              {stats.bestandene_module} {t("passed")}
            </span>
            <span className="text-muted-foreground">
              {stats.offene_module} {t("open")}
            </span>
            <span className="text-red-600 dark:text-red-400">
              {stats.nicht_bestandene_module} {t("failed")}
            </span>
          </div>
          <div
            className="h-2 w-full overflow-hidden rounded-full bg-muted"
            aria-label={fortschritt}
          >
            <div
              className="h-full rounded-full bg-primary transition-all duration-500"
              style={{ width: progressWidth }}
              role="progressbar"
              aria-valuenow={stats.fortschritt_prozent}
              aria-valuemin={0}
              aria-valuemax={100}
            />
          </div>
          <span className="text-xs text-muted-foreground">
            {fortschritt}
          </span>
        </div>
      </div>
    </div>
  );
}
