"use client";

import { useLocale, useTranslations } from "next-intl";
import { uhrzeit } from "@/lib/datum";
import { localText } from "@/lib/regelwerk";
import type { Termin } from "@/types/kalender";

/** Titel, bei Prüfungen und Abgaben mit Vorsatz, damit die Farbe nicht das einzige Zeichen ist. */
export function useTerminTitel() {
  const t = useTranslations("dashboard.schedule");
  const locale = useLocale();
  return (termin: Termin) => {
    const titel = localText(termin.titel, locale);
    return termin.art === "PRUEFUNG" || termin.art === "AUFGABE" ? t(`prefix.${termin.art}`, { title: titel }) : titel;
  };
}

export function terminDetails(t: Termin): string {
  const zeit = t.von && [uhrzeit(t.von), uhrzeit(t.bis)].filter(Boolean).join("–");
  return [zeit, t.ort, t.person].filter(Boolean).join(" · ");
}
