import type { LocalText, Meilenstein, Regelwerk, StudiengangStatus } from "@/types/study";

/** Text in der gewünschten Sprache, sonst Deutsch, sonst was da ist. */
export function localText(text: LocalText, locale: string): string {
  return text[locale] ?? text.de ?? Object.values(text)[0] ?? "";
}

/** 2 → "2,0", 1.67 → "1,67" */
export function formatNote(note: number, locale: string): string {
  return note.toLocaleString(locale, { minimumFractionDigits: 1, maximumFractionDigits: 3 });
}

/** Noten, die zum Status passen. Ohne Prüfungsergebnis gibt es keine Note. */
export function notenFuerStatus({ bewertung }: Regelwerk, status: StudiengangStatus): number[] {
  if (status === "PASSED") return bewertung.noten.filter((n) => n <= bewertung.bestanden_bis);
  if (status === "FAILED") return bewertung.noten.filter((n) => n > bewertung.bestanden_bis);
  return [];
}

const CHIP_COLORS = [
  "bg-blue-100 text-blue-700 dark:bg-blue-900/40 dark:text-blue-300",
  "bg-amber-100 text-amber-700 dark:bg-amber-900/40 dark:text-amber-300",
  "bg-purple-100 text-purple-700 dark:bg-purple-900/40 dark:text-purple-300",
  "bg-emerald-100 text-emerald-700 dark:bg-emerald-900/40 dark:text-emerald-300",
  "bg-rose-100 text-rose-700 dark:bg-rose-900/40 dark:text-rose-300",
  "bg-cyan-100 text-cyan-700 dark:bg-cyan-900/40 dark:text-cyan-300",
];

/** Bezeichnung und Farbe einer Prüfungsart; unbekannte Kürzel bleiben neutral. */
export function pruefungsart(regelwerk: Regelwerk, kuerzel: string, locale: string) {
  const index = regelwerk.pruefungsarten.findIndex((p) => p.kuerzel === kuerzel);
  return index < 0
    ? { name: kuerzel, color: "bg-muted text-muted-foreground" }
    : { name: localText(regelwerk.pruefungsarten[index].name, locale), color: CHIP_COLORS[index % CHIP_COLORS.length] };
}

/** Übersetzer für dashboard.requirements */
type T = (key: "semesters" | "modules" | "ects" | "none", values?: Record<string, string | number>) => string;

/** Anforderungen eines Meilensteins als lesbare Teile. */
export function anforderungen(m: Meilenstein, t: T): string[] {
  const teile = [
    m.semester.length > 0 && t("semesters", { count: m.semester.length, list: m.semester.join(", ") }),
    m.module.length > 0 && t("modules", { list: m.module.join(", ") }),
    m.mindest_ects !== null && t("ects", { n: m.mindest_ects }),
  ].filter((x): x is string => !!x);
  return teile.length > 0 ? teile : [t("none")];
}
