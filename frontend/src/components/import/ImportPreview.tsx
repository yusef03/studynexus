"use client";

import { useLocale, useTranslations } from "next-intl";
import { formatEuro, formatTag } from "@/lib/datum";
import { formatNote } from "@/lib/regelwerk";
import { semesterLabel } from "@/lib/semesterUtils";
import { cn } from "@/lib/utils";
import type { ImportErgebnis, ImportZeile } from "@/types/import";

const FARBE: Record<ImportZeile["aktion"], string> = {
  NEU: "text-green-700 dark:text-green-400",
  GEAENDERT: "text-blue-700 dark:text-blue-400",
  GLEICH: "text-muted-foreground",
  BEHALTEN: "text-muted-foreground",
  UNBEKANNT: "text-amber-700 dark:text-amber-400",
};

/** Was beim Übernehmen passiert, Zeile für Zeile. */
export function ImportPreview({ ergebnis }: { ergebnis: ImportErgebnis }) {
  const t = useTranslations("dashboard.import");
  const tStatus = useTranslations("dashboard.modules.status");
  const locale = useLocale();

  const details = (z: ImportZeile) =>
    [
      z.status && ergebnis.art !== "BEITRAEGE" && tStatus(z.status),
      z.note !== null && formatNote(z.note, locale),
      z.fehlversuche > 0 && t("failedBefore", { n: z.fehlversuche }),
      z.datum && formatTag(z.datum, locale),
      z.betrag !== null && formatEuro(z.betrag, locale),
      z.semester && ergebnis.art !== "BEITRAEGE" && semesterLabel(z.semester, locale),
    ].filter(Boolean).join(" · ");

  return (
    <div className="space-y-3">
      <div>
        <p className="font-medium">{t(`kinds.${ergebnis.art}`)}</p>
        {ergebnis.studiengang && (
          <p className="text-sm text-muted-foreground">
            {[ergebnis.studiengang, ergebnis.po_version, ergebnis.start_semester && t("start", { sem: semesterLabel(ergebnis.start_semester, locale) })]
              .filter(Boolean).join(" · ")}
          </p>
        )}
      </div>
      <ul className="max-h-80 divide-y overflow-y-auto rounded-lg border">
        {ergebnis.zeilen.map((z, i) => (
          <li key={i} className="flex items-start justify-between gap-3 px-3 py-2 text-sm">
            <div className="min-w-0">
              <p className="font-medium">{ergebnis.art === "BEITRAEGE" ? semesterLabel(z.name, locale) : z.name}</p>
              <p className="text-xs text-muted-foreground">{details(z)}</p>
            </div>
            <span className={cn("shrink-0 text-xs font-medium", FARBE[z.aktion])}>{t(`actions.${z.aktion}`)}</span>
          </li>
        ))}
      </ul>
      {ergebnis.zeilen.some((z) => z.aktion === "UNBEKANNT") && <p className="text-xs text-muted-foreground">{t("unknownHint")}</p>}
    </div>
  );
}
