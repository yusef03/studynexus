import type { Termin } from "@/types/kalender";
import type { PlanEintrag, Regelwerk, StudentModuleResponse, UserProgramResponse } from "@/types/study";

/** Absichtlich ein erfundener Studiengang: Die Oberfläche darf keine echte PO kennen. */
export const regelwerk: Regelwerk = {
  bewertung: {
    noten: [1, 2, 3, 4, 5, 6],
    bestanden_bis: 4,
    gewichtung: "ECTS",
    nachkommastellen: 2,
    rundung: "RUNDEN",
    praedikate: [
      { bis: 2, name: { de: "Prima", en: "Great" } },
      { bis: 6, name: { de: "Rest" } },
    ],
    auszeichnung_bis: 1.1,
  },
  versuche: {
    standard: 4,
    ergaenzungspruefungen_max: 2,
    wiederholungsfrist_monate: 9,
    verbesserungen_max: 5,
    verbesserung_bis_semester: 8,
  },
  wahlpflicht: { anzahl: 3 },
  sammelmodule: [
    {
      modul: "PHY-9",
      anzahl: 2,
      ects_pro_fach: 4,
      kategorien: [{ key: "LAB", name: { de: "Laborfach" }, mindestens: 1 }],
      vorschlaege: [{ name: "Optiklabor", ects: 3, kategorie: "LAB" }],
    },
  ],
  zusatzmodule_zaehlen: false,
  meilensteine: [],
  pruefungsarten: [{ kuerzel: "KL", name: { de: "Klausur" } }],
  semesterbeginn: { winter_monat: 9, sommer_monat: 3 },
  planung: { ects_pro_semester: 30 },
  hinweise: [{ de: "Ein Hinweis" }],
  quellen: [{ name: "PO Physik", url: "https://example.org/po" }],
};

export const program: UserProgramResponse = {
  id: "up-1",
  user_id: "u-1",
  exam_regulation_id: "er-1",
  start_semester: "2024W",
  ects_pro_semester: null,
  aktuelles_semester: "2026W",
  fachsemester: 5,
  created_at: "2026-01-01T00:00:00Z",
  exam_regulation: { id: "er-1", program_id: "p-1", version: "2030", gueltig_ab: null, ist_aktuell: true },
  program: { id: "p-1", faculty_id: "f-1", name: "Physik", abschluss: "B.Sc.", regelstudienzeit: 7, gesamt_ects: 210 },
  regelwerk,
  regelwerk_hinterlegt: true,
};

export function makeModule(
  overrides: Partial<Omit<StudentModuleResponse, "module">> & { module?: Partial<StudentModuleResponse["module"]> | null } = {},
): StudentModuleResponse {
  const { module, ...rest } = overrides;
  const id = rest.module_id === undefined ? "mod-1" : rest.module_id;
  return {
    id: "sm-1",
    user_id: "u-1",
    module_id: id,
    custom_name: null,
    custom_ects: null,
    status: "PLANNED",
    note: null,
    versuch_nummer: 1,
    anmelde_datum: null,
    pruefungs_datum: null,
    pruefung_von: null,
    pruefung_bis: null,
    pruefung_ort: null,
    pruefer: null,
    fehlversuch_semester: null,
    semester: null,
    custom_ist_benotet: null,
    parent_module_id: null,
    kategorie: null,
    zaehlt: null,
    fehlversuche: 0,
    max_versuche: 4,
    zaehlt_fuer_abschluss: false,
    endgueltig_nicht_bestanden: false,
    ist_abgeleitet: false,
    faecher_bestanden: null,
    faecher_noetig: null,
    fehlende_kategorien: [],
    verbesserung_moeglich: false,
    geplant_fuer: null,
    hinweise: [],
    wiederholen_bis: null,
    prerequisites_met: true,
    ...rest,
    module: module === null || id === null ? null : {
      id,
      exam_regulation_id: "er-1",
      name: "Mechanik",
      kuerzel: "PHY-1",
      ects: 6,
      semester_empfehlung: 1,
      modul_typ: "PFLICHT",
      ist_benotet: true,
      max_versuche: 4,
      gewichtung: 1,
      has_prerequisites: false,
      pruefungsart: "KL",
      sws: 4,
      ...module,
    },
  };
}

/** fetch-Ersatz: beantwortet "METHODE pfad" aus der Tabelle, alles andere mit 404. Ein Error wird zu 422. */
export function mockApi(routes: Record<string, unknown>) {
  const fetchMock = jest.fn(async (url: string, init?: RequestInit) => {
    const hit = routes[`${init?.method ?? "GET"} ${url}`];
    if (hit === undefined) return antwort(404, { detail: "not found" });
    if (hit instanceof Error) return antwort(422, { detail: hit.message });
    return antwort(200, hit);
  });
  global.fetch = fetchMock as unknown as typeof fetch;
  return {
    /** Inhalt der letzten Anfrage mit dieser Methode */
    body: (method: string) => {
      const call = fetchMock.mock.calls.filter(([, init]) => init?.method === method).pop();
      return call && JSON.parse(call[1]!.body as string);
    },
    urls: (method: string) => fetchMock.mock.calls.filter(([, init]) => init?.method === method).map(([url]) => url),
    called: (method: string) => fetchMock.mock.calls.some(([, init]) => init?.method === method),
  };
}

const antwort = (status: number, daten: unknown) => ({ ok: status < 400, status, json: async () => daten });

export function termin(werte: Partial<Termin> = {}): Termin {
  const datum = werte.datum ?? "2027-01-12";
  return {
    id: "t-1", art: "TERMIN", titel: { de: "Vorlesung" }, datum, bis_datum: datum, von: null, bis: null, ort: null, person: null,
    event_id: null, event_type: null, student_module_id: null, frist_art: null, versteckt: false, ...werte,
  };
}

export function planEintrag(werte: Partial<PlanEintrag> = {}): PlanEintrag {
  return {
    student_module_id: "sm-1", name: "Mechanik", kuerzel: "PHY-1", ects: 6, status: "PLANNED", note: null, versuch_nummer: 1, modul_typ: "PFLICHT",
    semester_empfehlung: 1, pruefungs_datum: null, automatisch: true, offene_wahl: false, verschiebbar: true, hinweise: [], wiederholen_bis: null, ...werte,
  };
}

export const hochschulen = {
  "GET /api/universities": [{ id: "uni-1", name: "Beispiel-Hochschule", kuerzel: "BH", stadt: "", bundesland: "", typ: "FH", email_domains: ["stud.example.org"], importformat: "bh" }],
  "GET /api/universities/uni-1/faculties": [{ id: "fac-1", university_id: "uni-1", name: "Naturwissenschaften", kuerzel: "N" }],
  "GET /api/faculties/fac-1/programs": [
    { id: "p-1", faculty_id: "fac-1", name: "Physik", abschluss: "B.Sc.", regelstudienzeit: 7, gesamt_ects: 210 },
    { id: "p-2", faculty_id: "fac-1", name: "Physik", abschluss: "M.Sc.", regelstudienzeit: 3, gesamt_ects: 90 },
  ],
  "GET /api/programs/p-1/exam-regulations": [
    { id: "er-0", program_id: "p-1", version: "2020", gueltig_ab: null, ist_aktuell: false },
    { id: "er-1", program_id: "p-1", version: "2030", gueltig_ab: null, ist_aktuell: true },
  ],
  "GET /api/programs/p-2/exam-regulations": [{ id: "er-2", program_id: "p-2", version: "2031", gueltig_ab: null, ist_aktuell: true }],
};
