import type { StudiengangStatus } from "./study";

export interface ImportZeile {
  name: string;
  aktion: "NEU" | "GEAENDERT" | "GLEICH" | "BEHALTEN" | "UNBEKANNT";
  kuerzel: string | null;
  status: StudiengangStatus | null;
  note: number | null;
  fehlversuche: number;
  semester: string | null;
  datum: string | null;
  betrag: number | null;
}

export interface ImportErgebnis {
  art: "NOTENSPIEGEL" | "PRUEFUNGEN" | "BEITRAEGE";
  angewendet: boolean;
  studiengang: string | null;
  po_version: string | null;
  start_semester: string | null;
  zeilen: ImportZeile[];
}
