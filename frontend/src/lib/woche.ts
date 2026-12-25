import { minuten, plusTage, tageZwischen, wochentag } from "@/lib/datum";
import type { SemesterInfo, Termin } from "@/types/kalender";

/** Termine mit Uhrzeit stehen im Raster, alles andere in der Zeile darüber. */
export const imRaster = (t: Termin) => t.von !== null && t.art !== "AUFGABE";

/** Mo–Fr, das Wochenende nur, wenn dort etwas liegt. */
export function sichtbareTage(montag: string, termine: Termin[]): string[] {
  const letzter = Math.max(4, ...termine.filter((t) => t.datum === t.bis_datum && t.datum >= montag).map((t) => wochentag(t.datum)));
  return Array.from({ length: letzter + 1 }, (_, i) => plusTage(montag, i));
}

/** Sichtbare Stunden: mindestens 8 bis 18 Uhr, bei früheren oder späteren Terminen mehr. */
export function stundenBereich(termine: Termin[]): { von: number; bis: number } {
  const raster = termine.filter(imRaster);
  return {
    von: Math.min(8, ...raster.map((t) => Math.floor(minuten(t.von!) / 60))),
    bis: Math.max(18, ...raster.map((t) => Math.ceil(ende(t) / 60))),
  };
}

/** Ende in Minuten, ohne Angabe eine Stunde nach Beginn. */
export function ende(t: Termin): number {
  return t.bis ? minuten(t.bis) : Math.min(minuten(t.von!) + 60, 24 * 60);
}

export interface Platz {
  termin: Termin;
  spur: number;
  spuren: number;
}

/** Legt Termine eines Tages, die sich überschneiden, nebeneinander. */
export function nebeneinander(termine: Termin[]): Platz[] {
  const sortiert = [...termine].sort((a, b) => minuten(a.von!) - minuten(b.von!) || ende(b) - ende(a));
  const plaetze: Platz[] = [];
  let gruppe: Platz[] = [];
  let spurEnde: number[] = [];
  for (const termin of sortiert) {
    const start = minuten(termin.von!);
    if (spurEnde.every((e) => e <= start)) {
      gruppe = [];
      spurEnde = [];
    }
    const frei = spurEnde.findIndex((e) => e <= start);
    const spur = frei < 0 ? spurEnde.length : frei;
    spurEnde[spur] = ende(termin);
    const platz = { termin, spur, spuren: 1 };
    gruppe.push(platz);
    gruppe.forEach((p) => (p.spuren = spurEnde.length));
    plaetze.push(platz);
  }
  return plaetze;
}

/** In welchem Semester die Woche liegt und die wievielte Vorlesungswoche es ist (null = vorlesungsfrei). */
export function wocheImSemester(montag: string, semester: SemesterInfo[]): { info: SemesterInfo; woche: number | null } | null {
  const freitag = plusTage(montag, 4);
  const vorlesung = semester.find((s) => s.vorlesung_von && s.vorlesung_bis && s.vorlesung_von <= freitag && s.vorlesung_bis >= montag);
  if (vorlesung) {
    const erster = plusTage(vorlesung.vorlesung_von!, -wochentag(vorlesung.vorlesung_von!));
    return { info: vorlesung, woche: tageZwischen(erster, montag) / 7 + 1 };
  }
  const info = semester.find((s) => s.von <= montag && montag <= s.bis);
  return info ? { info, woche: null } : null;
}
