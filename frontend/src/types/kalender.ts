import type { EventType } from "./event";
import type { LocalText } from "./study";

export interface Termin {
  id: string;
  art: "TERMIN" | "PRUEFUNG" | "FRIST" | "PAUSE" | "AUFGABE";
  titel: LocalText;
  datum: string;
  bis_datum: string;
  von: string | null;
  bis: string | null;
  ort: string | null;
  person: string | null;
  event_id: string | null;
  event_type: EventType | null;
  student_module_id: string | null;
  frist_art: string | null;
  versteckt: boolean;
}

export interface SemesterInfo {
  code: string;
  von: string;
  bis: string;
  vorlesung_von: string | null;
  vorlesung_bis: string | null;
  vorlaeufig: boolean;
  quelle: string | null;
}

export interface Kalender {
  heute: string;
  aktuelles_semester: string;
  semester: SemesterInfo[];
  termine: Termin[];
}
