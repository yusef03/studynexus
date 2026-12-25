export type StudiengangStatus = "PLANNED" | "REGISTERED" | "PASSED" | "FAILED";
export type ModulTyp = "PFLICHT" | "WAHLPFLICHT" | "ERGAENZEND";

/** Sprache → Text */
export type LocalText = Record<string, string>;

export interface Sammelmodul {
  modul: string;
  anzahl: number;
  ects_pro_fach: number;
  kategorien: { key: string; name: LocalText; mindestens: number }[];
  vorschlaege: { name: string; ects: number; kategorie: string | null }[];
}

/** Regeln einer Prüfungsordnung, siehe backend/app/schemas/regelwerk.py */
export interface Regelwerk {
  bewertung: {
    noten: number[];
    bestanden_bis: number;
    gewichtung: "GEWICHT" | "ECTS" | "ECTS_X_GEWICHT";
    nachkommastellen: number;
    rundung: "ABSCHNEIDEN" | "RUNDEN";
    praedikate: { bis: number; name: LocalText }[];
    auszeichnung_bis: number | null;
  };
  versuche: {
    standard: number;
    ergaenzungspruefungen_max: number | null;
    wiederholungsfrist_monate: number | null;
    verbesserungen_max: number | null;
    verbesserung_bis_semester: number | null;
  };
  wahlpflicht: { anzahl: number } | null;
  sammelmodule: Sammelmodul[];
  zusatzmodule_zaehlen: boolean;
  meilensteine: { key: string; name: LocalText; art: "BESTANDEN" | "ZULASSUNG"; semester: number[]; module: string[] }[];
  pruefungsarten: { kuerzel: string; name: LocalText }[];
  semesterbeginn: { winter_monat: number; sommer_monat: number };
  planung: { ects_pro_semester: number };
  hinweise: LocalText[];
  quellen: { name: string; url: string | null }[];
}

/** Stand eines Meilensteins mit seinen Anforderungen */
export interface Meilenstein {
  key: string;
  name: LocalText;
  art: "BESTANDEN" | "ZULASSUNG";
  erfuellt: boolean;
  semester: number[];
  module: string[];
  mindest_ects: number | null;
}

export interface UniversityResponse {
  id: string;
  name: string;
  kuerzel: string;
  stadt: string;
  bundesland: string;
  typ: string;
  /** Nur mit diesen Endungen kann man sich registrieren */
  email_domains: string[];
  /** Dokumente dieser Hochschule lassen sich einlesen */
  importformat: string | null;
}

export interface FacultyResponse {
  id: string;
  university_id: string;
  name: string;
  kuerzel: string;
}

export interface ProgramResponse {
  id: string;
  faculty_id: string;
  name: string;
  abschluss: string;
  regelstudienzeit: number;
  gesamt_ects: number;
}

export interface ExamRegulationResponse {
  id: string;
  program_id: string;
  version: string;
  gueltig_ab: string | null;
  ist_aktuell: boolean;
}

export interface ModuleResponse {
  id: string;
  exam_regulation_id: string;
  name: string;
  kuerzel: string | null;
  ects: number;
  semester_empfehlung: number | null;
  modul_typ: ModulTyp;
  ist_benotet: boolean;
  max_versuche: number;
  gewichtung: number;
  has_prerequisites: boolean;
  /** Kürzel, Bezeichnung steht in Regelwerk.pruefungsarten */
  pruefungsart: string | null;
  /** Semesterwochenstunden — null for project/thesis modules */
  sws: number | null;
}

export interface StudentModuleResponse {
  id: string;
  user_id: string;
  module_id: string | null;
  custom_name: string | null;
  custom_ects: number | null;
  status: StudiengangStatus;
  note: number | null;
  versuch_nummer: number;
  anmelde_datum: string | null;
  pruefungs_datum: string | null;
  pruefung_von: string | null;
  pruefung_bis: string | null;
  pruefung_ort: string | null;
  pruefer: string | null;
  /** Eigene Festlegung; null = der Planer findet den Platz */
  semester: string | null;
  fehlversuch_semester: string | null;
  /** null for catalogue modules (use module.ist_benotet). Set for custom ERGAENZEND modules. */
  custom_ist_benotet: boolean | null;
  /** Sammelmodul, zu dem dieses eigene Fach gehört */
  parent_module_id: string | null;
  kategorie: string | null;
  /** Eigene Wahl; null = automatisch */
  zaehlt: boolean | null;
  fehlversuche: number;
  max_versuche: number;
  zaehlt_fuer_abschluss: boolean | null;
  endgueltig_nicht_bestanden: boolean;
  /** Status und Note ergeben sich aus den Fächern und sind nicht direkt änderbar */
  ist_abgeleitet: boolean;
  faecher_bestanden: number | null;
  faecher_noetig: number | null;
  fehlende_kategorien: string[];
  verbesserung_moeglich: boolean;
  geplant_fuer: string | null;
  hinweise: PlanHinweis[];
  wiederholen_bis: string | null;
  /** null on mutations, computed on GET /me/modules. */
  prerequisites_met: boolean | null;
  module: ModuleResponse | null;
}

export interface StudentModulesBySemester {
  /** Semestercode wie "2026W"; null = noch ohne Platz */
  semester: string | null;
  fachsemester: number | null;
  modules: StudentModuleResponse[];
}

/** Warum ein Platz im Studienverlauf nicht passt, siehe backend/app/services/planung.py */
export type PlanHinweis = "VORAUSSETZUNG" | "ANGEBOT" | "FRIST";

export interface PlanEintrag {
  /** null = Wahlpflichtmodul, das noch nicht gewählt ist */
  student_module_id: string | null;
  name: string | null;
  kuerzel: string | null;
  ects: number;
  status: StudiengangStatus;
  note: number | null;
  versuch_nummer: number;
  modul_typ: ModulTyp | null;
  semester_empfehlung: number | null;
  pruefungs_datum: string | null;
  automatisch: boolean;
  offene_wahl: boolean;
  verschiebbar: boolean;
  hinweise: PlanHinweis[];
  wiederholen_bis: string | null;
}

export interface PlanSemester {
  semester: string;
  fachsemester: number;
  ects: number;
  eintraege: PlanEintrag[];
}

export interface PlanResponse {
  aktuelles_semester: string;
  start_semester: string;
  ects_pro_semester: number;
  regelstudienzeit: number;
  abschluss_semester: string | null;
  abschluss_fachsemester: number | null;
  semester: PlanSemester[];
  ohne_platz: PlanEintrag[];
}

/** Response shape for GET /exam-regulations/{id}/modules */
export interface ModulesBySemester {
  semester: number | null;
  modules: ModuleResponse[];
}

export interface StatsResponse {
  gpa: number | null;
  erreichte_ects: number;
  gesamt_ects: number;
  fortschritt_prozent: number;
  bestandene_module: number;
  nicht_bestandene_module: number;
  offene_module: number;
  /** Ungekürzter Durchschnitt, nur zur Info */
  gpa_genau: number | null;
  praedikat: LocalText | null;
  auszeichnung: boolean;
  /** Bestanden, zählt aber nicht für den Abschluss */
  zusatz_ects: number;
  meilensteine: Meilenstein[];
}

export interface UserProgramResponse {
  id: string;
  user_id: string;
  exam_regulation_id: string;
  start_semester: string;
  /** Eigenes Tempo; null = Vorgabe der Prüfungsordnung */
  ects_pro_semester: number | null;
  aktuelles_semester: string;
  fachsemester: number;
  created_at: string;
  exam_regulation: ExamRegulationResponse;
  program: ProgramResponse;
  regelwerk: Regelwerk;
  /** false = für diese PO sind noch keine Regeln hinterlegt */
  regelwerk_hinterlegt: boolean;
}
