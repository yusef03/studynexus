export const THEME_COOKIE = "theme";
export const THEMES = ["system", "light", "dark"] as const;
export type Theme = (typeof THEMES)[number];

/** Klasse für <html>. Ohne Klasse gilt die Einstellung des Geräts, siehe globals.css. */
export function themeKlasse(wert: string | undefined): "light" | "dark" | undefined {
  return wert === "light" || wert === "dark" ? wert : undefined;
}
