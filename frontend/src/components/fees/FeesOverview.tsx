"use client";

import { useState } from "react";
import { CheckCircle2, Circle, Pencil } from "lucide-react";
import { useLocale, useTranslations } from "next-intl";
import { Button } from "@/components/ui/button";
import { Hinweis, Laden } from "@/components/ui/feedback";
import { useBeitraege } from "@/hooks/queries/study";
import { formatEuro, formatZeitraum } from "@/lib/datum";
import { semesterLabel } from "@/lib/semesterUtils";
import { cn } from "@/lib/utils";
import { FeeDialog } from "./FeeDialog";

/** Semesterbeiträge, das neueste Semester zuerst. */
export function FeesOverview() {
  const t = useTranslations("dashboard.fees");
  const locale = useLocale();
  const { data, isError } = useBeitraege();
  const [offen, setOffen] = useState<string | null>(null);

  if (isError) return <Hinweis art="fehler">{t("loadError")}</Hinweis>;
  if (!data) return <Laden text={t("loading")} />;
  const bearbeitet = data.semester.find((b) => b.semester === offen);

  return (
    <>
      <p className="text-sm text-muted-foreground">
        {t("total")} <span className="font-semibold text-foreground">{formatEuro(data.gesamt_bezahlt, locale)}</span>
      </p>
      <ul className="space-y-3">
        {[...data.semester].reverse().map((b) => (
          <li key={b.semester} className={cn("rounded-xl border bg-card shadow-sm p-4 sm:p-5", b.semester === data.aktuelles_semester && "border-primary/60")}>
            <div className="flex flex-wrap items-start justify-between gap-3">
              <div>
                <h2 className="font-semibold">
                  {semesterLabel(b.semester, locale)}
                  <span className="ml-2 text-xs font-normal text-muted-foreground">
                    {t("semester", { n: b.fachsemester })}{b.semester === data.aktuelles_semester && ` · ${t("now")}`}
                  </span>
                </h2>
                <p className={cn("mt-1 flex items-center gap-1.5 text-sm", b.bezahlt ? "text-green-700 dark:text-green-400" : "text-muted-foreground")}>
                  {b.bezahlt ? <CheckCircle2 className="h-4 w-4" aria-hidden="true" /> : <Circle className="h-4 w-4" aria-hidden="true" />}
                  {b.bezahlt ? t("paid") : t("open")}
                </p>
              </div>
              <div className="flex items-center gap-2">
                <span className="text-xl font-bold tabular-nums">{b.herkunft === "FEHLT" ? "–" : formatEuro(b.summe, locale)}</span>
                <Button variant="ghost" size="icon" onClick={() => setOffen(b.semester)} aria-label={t("editTitle", { sem: semesterLabel(b.semester, locale) })}>
                  <Pencil className="h-4 w-4" />
                </Button>
              </div>
            </div>
            {b.posten.length > 1 && (
              <dl className="mt-3 divide-y border-t text-sm">
                {b.posten.map((p, i) => (
                  <div key={i} className="flex justify-between gap-4 py-1.5">
                    <dt className="text-muted-foreground">{p.name}</dt>
                    <dd className="tabular-nums">{formatEuro(Number(p.betrag), locale)}</dd>
                  </div>
                ))}
              </dl>
            )}
            <p className="mt-2 text-xs text-muted-foreground">
              {[
                t(`origin.${b.herkunft}`),
                !b.bezahlt && b.rueckmeldung_von && b.rueckmeldung_bis && t("period", { range: formatZeitraum(b.rueckmeldung_von, b.rueckmeldung_bis, locale) }),
              ].filter(Boolean).join(" · ")}
            </p>
          </li>
        ))}
      </ul>
      {bearbeitet && <FeeDialog beitrag={bearbeitet} onClose={() => setOffen(null)} />}
    </>
  );
}
