/**
 * Semester stehen überall als Code: "2026W" = Winter 2026/27, "2027S" = Sommer 2027.
 * Welches Semester gerade läuft, sagt das Backend, denn das legt die Hochschule fest.
 */

/** "2026W" → "WiSe 2026/27", englisch "Winter 2026/27" */
export function semesterLabel(code: string, locale: string): string {
  const jahr = Number(code.slice(0, 4));
  if (code.endsWith("W")) {
    return `${locale === "en" ? "Winter" : "WiSe"} ${jahr}/${String((jahr + 1) % 100).padStart(2, "0")}`;
  }
  return `${locale === "en" ? "Summer" : "SoSe"} ${jahr}`;
}

export function semesterPlus(code: string, anzahl: number): string {
  const index = Number(code.slice(0, 4)) * 2 + (code.endsWith("W") ? 1 : 0) + anzahl;
  return `${Math.floor(index / 2)}${index % 2 ? "W" : "S"}`;
}

/** Mögliche Startsemester, neueste zuerst: vom nächsten Jahr zehn Jahre zurück. */
export function startSemesterOptionen(heute = new Date()): string[] {
  const neuestes = `${heute.getFullYear() + 1}S`;
  return Array.from({ length: 20 }, (_, i) => semesterPlus(neuestes, -i));
}
