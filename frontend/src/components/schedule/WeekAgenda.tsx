"use client";

import { useLocale, useTranslations } from "next-intl";
import { formatTag, plusTage } from "@/lib/datum";
import { cn } from "@/lib/utils";
import type { Termin } from "@/types/kalender";
import { terminFarbe } from "./termin";
import { terminDetails, useTerminTitel } from "./TerminText";

interface Props {
  von: string;
  tage: number;
  heute: string;
  termine: Termin[];
  onTermin?: (t: Termin) => void;
  leer: string;
}

/** Liste nach Tagen, fürs Handy und die Übersicht. Zeiträume stehen am ersten sichtbaren Tag. */
export function WeekAgenda({ von, tage, heute, termine, onTermin, leer }: Props) {
  const t = useTranslations("dashboard.schedule");
  const locale = useLocale();
  const titel = useTerminTitel();

  const gruppen = Array.from({ length: tage }, (_, i) => plusTage(von, i))
    .map((tag) => ({ tag, eintraege: termine.filter((x) => (x.datum < von ? von : x.datum) === tag) }))
    .filter((g) => g.eintraege.length > 0);
  if (gruppen.length === 0) return <p className="py-6 text-center text-sm text-muted-foreground">{leer}</p>;

  return (
    <div className="space-y-4">
      {gruppen.map(({ tag, eintraege }) => (
        <section key={tag}>
          <h3 className={cn("mb-1.5 text-xs font-semibold text-muted-foreground", tag === heute && "text-primary")}>
            {tag === heute ? t("today") : formatTag(tag, locale, { weekday: "long", day: "numeric", month: "long" })}
          </h3>
          <ul className="space-y-1.5">
            {eintraege.map((x) => (
              <li key={x.id}>
                <button
                  type="button"
                  disabled={!onTermin}
                  onClick={() => onTermin?.(x)}
                  className={cn("w-full rounded-lg border px-3 py-2 text-left text-sm", terminFarbe(x), x.versteckt && "border-dashed opacity-50")}
                >
                  <span className="block font-medium">{titel(x)}</span>
                  <span className="block text-xs opacity-80">
                    {x.bis_datum > x.datum
                      ? t("until", { date: formatTag(x.bis_datum, locale, { day: "numeric", month: "long" }) })
                      : terminDetails(x)}
                  </span>
                </button>
              </li>
            ))}
          </ul>
        </section>
      ))}
    </div>
  );
}
