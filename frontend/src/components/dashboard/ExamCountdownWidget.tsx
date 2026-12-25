"use client";

import { useState } from "react";
import { GraduationCap } from "lucide-react";
import { useLocale, useTranslations } from "next-intl";
import { ModuleDialog } from "@/components/study/ModuleDialog";
import { useUserModules } from "@/hooks/queries/study";
import { formatTag, tageZwischen, uhrzeit } from "@/lib/datum";
import { alleModule, modulName } from "@/lib/module";
import { cn } from "@/lib/utils";
import { Karte } from "./Karte";

/** Alle angemeldeten Prüfungen mit Termin, die nächste zuerst. */
export function ExamCountdownWidget({ heute }: { heute: string }) {
  const t = useTranslations("dashboard.widgets.exams");
  const locale = useLocale();
  const { data: gruppen } = useUserModules();
  const [offen, setOffen] = useState<string | null>(null);
  if (!gruppen) return null;

  const angemeldet = alleModule(gruppen).filter((m) => m.status === "REGISTERED");
  const pruefungen = angemeldet
    .filter((m) => m.pruefungs_datum && m.pruefungs_datum >= heute)
    .sort((a, b) => a.pruefungs_datum!.localeCompare(b.pruefungs_datum!));
  // Termin vorbei, aber noch kein Ergebnis eingetragen
  const ohneErgebnis = angemeldet.filter((m) => m.pruefungs_datum && m.pruefungs_datum < heute);

  return (
    <Karte Icon={GraduationCap} title={t("title")} aside={pruefungen.length > 0 && t("count", { n: pruefungen.length })}>
      {pruefungen.length === 0 && <p className="text-sm text-muted-foreground">{t("none")}</p>}
      <ul className="grid gap-2 sm:grid-cols-2">
        {pruefungen.map((m) => {
          const tage = tageZwischen(heute, m.pruefungs_datum!);
          return (
            <li key={m.id}>
              <button type="button" onClick={() => setOffen(m.id)} className="flex h-full w-full items-center gap-3 rounded-lg border p-3 text-left hover:bg-muted/40">
                <span className={cn("w-14 shrink-0 text-center text-xs text-muted-foreground", tage <= 14 && "text-red-600 dark:text-red-400")}>
                  <span className="block text-2xl font-bold leading-tight tabular-nums">{tage}</span>
                  {t("days", { n: tage })}
                </span>
                <span className="min-w-0">
                  <span className="block text-sm font-medium">{modulName(m)}</span>
                  <span className="block text-xs text-muted-foreground">
                    {[
                      formatTag(m.pruefungs_datum!, locale, { weekday: "short", day: "numeric", month: "short" }),
                      uhrzeit(m.pruefung_von), m.pruefung_ort, m.versuch_nummer > 1 && t("attempt", { n: m.versuch_nummer }),
                    ].filter(Boolean).join(" · ")}
                  </span>
                </span>
              </button>
            </li>
          );
        })}
      </ul>
      {ohneErgebnis.length > 0 && (
        <p className="mt-3 text-xs text-muted-foreground">
          {t("missingResult")}{" "}
          {ohneErgebnis.map((m, i) => (
            <span key={m.id}>
              {i > 0 && ", "}
              <button type="button" onClick={() => setOffen(m.id)} className="text-primary hover:underline">{modulName(m)}</button>
            </span>
          ))}
        </p>
      )}
      {offen && <ModuleDialog id={offen} onClose={() => setOffen(null)} />}
    </Karte>
  );
}
