export const COOKIE = "access_token";

/** Liest den Inhalt des Tokens ohne Prüfung. Nur für die Anzeige, die Rechte prüft das Backend. */
export function istAdmin(token: string | undefined): boolean {
  try {
    const b64 = token!.split(".")[1].replace(/-/g, "+").replace(/_/g, "/");
    return JSON.parse(atob(b64.padEnd(Math.ceil(b64.length / 4) * 4, "="))).is_admin === true;
  } catch {
    return false;
  }
}

/** Nur Seiten dieser App, sonst könnte ein Link nach dem Anmelden auf eine fremde Seite führen. */
export function sicheresZiel(ziel: string | undefined, ersatz: string): string {
  return ziel && /^\/(de|en)(\/[\w\-/]*)?$/.test(ziel) && !ziel.includes("//") ? ziel : ersatz;
}
