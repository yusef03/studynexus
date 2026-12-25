/** Kalendertage als "YYYY-MM-DD". Gerechnet wird in UTC, damit die Zeitumstellung keinen Tag verschluckt. */

const TAG = 24 * 60 * 60 * 1000;
const alsUtc = (tag: string) => Date.parse(`${tag}T00:00:00Z`);

export function plusTage(tag: string, anzahl: number): string {
  return new Date(alsUtc(tag) + anzahl * TAG).toISOString().slice(0, 10);
}

export function tageZwischen(von: string, bis: string): number {
  return Math.round((alsUtc(bis) - alsUtc(von)) / TAG);
}

/** 0 = Montag */
export function wochentag(tag: string): number {
  return (new Date(alsUtc(tag)).getUTCDay() + 6) % 7;
}

export const montag = (tag: string) => plusTage(tag, -wochentag(tag));

/** Kalendertag eines Zeitpunkts. Ohne Zeitzone gilt die Uhr des Geräts. */
export function kalendertag(zeitpunkt = new Date(), timeZone?: string): string {
  return new Intl.DateTimeFormat("sv-SE", { timeZone }).format(zeitpunkt);
}

export function formatTag(tag: string, locale: string, optionen: Intl.DateTimeFormatOptions = { dateStyle: "medium" }): string {
  return new Intl.DateTimeFormat(locale, { ...optionen, timeZone: "UTC" }).format(alsUtc(tag));
}

export function formatZeitraum(von: string, bis: string, locale: string): string {
  return von === bis ? formatTag(von, locale) : `${formatTag(von, locale)} – ${formatTag(bis, locale)}`;
}

/** "10:15:00" → "10:15" */
export const uhrzeit = (zeit: string | null) => zeit?.slice(0, 5) ?? "";

/** "10:15" → 615 */
export function minuten(zeit: string): number {
  const [h, m] = zeit.split(":").map(Number);
  return h * 60 + m;
}

export function formatEuro(betrag: number, locale: string): string {
  return new Intl.NumberFormat(locale, { style: "currency", currency: "EUR" }).format(betrag);
}
