export interface Posten {
  name: string;
  /** Dezimalzahl als Text, damit kein Cent verloren geht */
  betrag: string;
}

export interface Beitrag {
  semester: string;
  fachsemester: number;
  posten: Posten[];
  summe: number;
  bezahlt: boolean;
  herkunft: "EIGEN" | "HOCHSCHULE" | "SCHAETZUNG" | "FEHLT";
  rueckmeldung_von: string | null;
  rueckmeldung_bis: string | null;
  quelle: string | null;
}

export interface Beitraege {
  aktuelles_semester: string;
  semester: Beitrag[];
  gesamt_bezahlt: number;
}
