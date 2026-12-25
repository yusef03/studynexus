import type { EventType } from "@/types/event";
import type { Termin } from "@/types/kalender";

const BLAU = "border-blue-500/40 bg-blue-50 text-blue-900 dark:bg-blue-950 dark:text-blue-100";
const GRUEN = "border-emerald-500/40 bg-emerald-50 text-emerald-900 dark:bg-emerald-950 dark:text-emerald-100";
const ROT = "border-red-500/60 bg-red-50 text-red-900 dark:bg-red-950 dark:text-red-100";
const ORANGE = "border-orange-500/40 bg-orange-50 text-orange-900 dark:bg-orange-950 dark:text-orange-100";
const LILA = "border-purple-500/40 bg-purple-50 text-purple-900 dark:bg-purple-950 dark:text-purple-100";
const GELB = "border-amber-500/50 bg-amber-50 text-amber-900 dark:bg-amber-950 dark:text-amber-100";
const GRAU = "border-border bg-muted text-muted-foreground";

const NACH_TYP: Partial<Record<EventType, string>> = {
  EXERCISE: GRUEN, TUTORIAL: GRUEN, PRACTICUM: GRUEN, SEMINAR: GRUEN, EXAM: ROT, WORK: ORANGE, LIFE: LILA, FOCUS: GELB, CUSTOM_STUDY: GELB,
};

export function terminFarbe(t: Termin): string {
  if (t.art === "PRUEFUNG") return ROT;
  if (t.art === "PAUSE") return GRAU;
  if (t.art === "FRIST") return GELB;
  if (t.art === "AUFGABE") return LILA;
  return (t.event_type && NACH_TYP[t.event_type]) || BLAU;
}
