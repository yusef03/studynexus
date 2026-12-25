"use client";

import { useEffect, useState } from "react";
import { useLocale, useTranslations } from "next-intl";
import { formatTag, minuten, wochentag } from "@/lib/datum";
import { cn } from "@/lib/utils";
import { ende, imRaster, nebeneinander, sichtbareTage, stundenBereich } from "@/lib/woche";
import type { Termin } from "@/types/kalender";
import { terminFarbe } from "./termin";
import { terminDetails, useTerminTitel } from "./TerminText";

const STUNDE = 52; // Pixel
const RASTER = 15; // Minuten

interface Props {
  montag: string;
  heute: string;
  termine: Termin[];
  onTermin: (t: Termin) => void;
  onLuecke: (tag: string, zeit: string) => void;
}

function useJetzt(): number | null {
  const [jetzt, setJetzt] = useState<number | null>(null);
  useEffect(() => {
    const stelle = () => setJetzt(new Date().getHours() * 60 + new Date().getMinutes());
    const start = setTimeout(stelle, 0);
    const takt = setInterval(stelle, 60_000);
    return () => {
      clearTimeout(start);
      clearInterval(takt);
    };
  }, []);
  return jetzt;
}

export function WeekGrid({ montag, heute, termine, onTermin, onLuecke }: Props) {
  const t = useTranslations("dashboard.schedule");
  const locale = useLocale();
  const titel = useTerminTitel();
  const jetzt = useJetzt();

  const tage = sichtbareTage(montag, termine);
  const { von, bis } = stundenBereich(termine);
  const spalten = { gridTemplateColumns: `3.5rem repeat(${tage.length}, minmax(0, 1fr))` };
  const oben = (min: number) => ((min - von * 60) / 60) * STUNDE;
  const ganztags = termine.filter((x) => !imRaster(x) && x.datum <= tage[tage.length - 1]);

  const klick = (tag: string) => (e: React.MouseEvent<HTMLDivElement>) => {
    const y = e.clientY - e.currentTarget.getBoundingClientRect().top;
    const min = von * 60 + Math.floor(((y / STUNDE) * 60) / RASTER) * RASTER;
    onLuecke(tag, `${String(Math.floor(min / 60)).padStart(2, "0")}:${String(min % 60).padStart(2, "0")}`);
  };

  return (
    <div className="overflow-hidden rounded-xl border bg-card shadow-sm">
      <div className="grid border-b" style={spalten}>
        <div />
        {tage.map((tag) => (
          <div key={tag} className={cn("border-l px-2 py-2 text-center text-sm", tag === heute && "bg-primary/5 font-semibold text-primary")}>
            {formatTag(tag, locale, { weekday: "short", day: "numeric", month: "numeric" })}
          </div>
        ))}
      </div>

      {ganztags.length > 0 && (
        <div className="grid gap-y-1 border-b py-1" style={spalten} aria-label={t("allDay")}>
          {ganztags.map((x) => {
            const start = x.datum < montag ? 0 : wochentag(x.datum);
            const letzter = x.bis_datum > tage[tage.length - 1] ? tage.length - 1 : wochentag(x.bis_datum);
            return (
              <button
                key={x.id}
                type="button"
                onClick={() => onTermin(x)}
                title={titel(x)}
                className={cn("mx-0.5 truncate rounded border px-2 py-0.5 text-left text-xs", terminFarbe(x))}
                style={{ gridColumn: `${start + 2} / ${letzter + 3}` }}
              >
                {titel(x)}
              </button>
            );
          })}
        </div>
      )}

      <div className="max-h-[65vh] overflow-y-auto">
        <div className="grid" style={{ ...spalten, height: (bis - von) * STUNDE }}>
          <div className="relative">
            {Array.from({ length: bis - von - 1 }, (_, i) => (
              <span key={i} className="absolute right-2 -translate-y-1/2 text-xs text-muted-foreground" style={{ top: (i + 1) * STUNDE }}>
                {von + i + 1}:00
              </span>
            ))}
          </div>
          {tage.map((tag) => (
            <div
              key={tag}
              onClick={klick(tag)}
              className={cn("relative cursor-pointer border-l", tag === heute && "bg-primary/5")}
              style={{ backgroundImage: "linear-gradient(to bottom, hsl(var(--border)) 1px, transparent 1px)", backgroundSize: `100% ${STUNDE}px` }}
            >
              {nebeneinander(termine.filter((x) => imRaster(x) && x.datum === tag)).map(({ termin, spur, spuren }) => {
                const start = minuten(termin.von!);
                return (
                  <button
                    key={termin.id}
                    type="button"
                    onClick={(e) => { e.stopPropagation(); onTermin(termin); }}
                    className={cn(
                      "absolute overflow-hidden rounded-md border px-1.5 py-1 text-left text-xs leading-tight hover:z-10 hover:shadow-md",
                      terminFarbe(termin), termin.versteckt && "border-dashed opacity-50",
                    )}
                    style={{
                      top: oben(start) + 1,
                      height: Math.max(((ende(termin) - start) / 60) * STUNDE - 2, 18),
                      left: `calc(${(spur / spuren) * 100}% + 2px)`,
                      width: `calc(${100 / spuren}% - 4px)`,
                    }}
                  >
                    <span className="block truncate font-semibold">{titel(termin)}</span>
                    <span className="block opacity-80">{terminDetails(termin)}</span>
                  </button>
                );
              })}
              {tag === heute && jetzt !== null && jetzt >= von * 60 && jetzt < bis * 60 && (
                <div className="pointer-events-none absolute inset-x-0 z-20 h-0.5 bg-red-500" style={{ top: oben(jetzt) }} aria-hidden="true" />
              )}
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}
