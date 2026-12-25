"use client";

import { useLocale, useTranslations } from "next-intl";
import { CheckCircle2, Circle, GraduationCap, Lock, Unlock } from "lucide-react";
import { useUserStats } from "@/hooks/queries/study";
import { anforderungen, localText } from "@/lib/regelwerk";
import { cn } from "@/lib/utils";
import { Karte } from "./Karte";

/** Zeigt die Meilensteine, die das Regelwerk der eigenen PO vorgibt. */
export function MilestoneWidget() {
  const t = useTranslations("dashboard.milestone");
  const tReq = useTranslations("dashboard.requirements");
  const locale = useLocale();
  const { data: stats } = useUserStats();

  if (!stats || stats.meilensteine.length === 0) return null;

  return (
    <Karte Icon={GraduationCap} title={t("title")}>
      <ul className="space-y-3">
        {stats.meilensteine.map((m) => {
          const exam = m.art === "BESTANDEN";
          const Icon = exam ? (m.erfuellt ? CheckCircle2 : Circle) : m.erfuellt ? Unlock : Lock;
          const label = exam ? (m.erfuellt ? t("passed") : t("open")) : m.erfuellt ? t("unlocked") : t("locked");
          return (
            <li key={m.key}>
              <div className="flex items-start gap-2">
                <Icon className={cn("w-4 h-4 mt-0.5 shrink-0", m.erfuellt ? "text-emerald-500" : "text-muted-foreground")} />
                <span className="text-sm font-medium flex-1">{localText(m.name, locale)}</span>
                <span className={cn("text-xs font-medium", m.erfuellt ? "text-emerald-600 dark:text-emerald-400" : "text-muted-foreground")}>
                  {label}
                </span>
              </div>
              {!m.erfuellt && (
                <p className="ml-6 mt-0.5 text-xs text-muted-foreground">{anforderungen(m, tReq).join(" · ")}</p>
              )}
              {!m.erfuellt && m.mindest_ects !== null && (
                <div className="ml-6 mt-1.5 flex items-center gap-2">
                  <div className="flex-1 bg-muted rounded-full h-1.5 overflow-hidden">
                    <div
                      className="h-full rounded-full bg-primary"
                      style={{ width: `${Math.min(100, (stats.erreichte_ects / m.mindest_ects) * 100)}%` }}
                    />
                  </div>
                  <span className="text-xs text-muted-foreground">
                    {t("ectsProgress", { current: stats.erreichte_ects, required: m.mindest_ects })}
                  </span>
                </div>
              )}
            </li>
          );
        })}
      </ul>
    </Karte>
  );
}
