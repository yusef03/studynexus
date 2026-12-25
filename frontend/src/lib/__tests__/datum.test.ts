import { formatEuro, formatZeitraum, kalendertag, montag, plusTage, tageZwischen, uhrzeit, wochentag } from "../datum";

it("rechnet über Monate und die Zeitumstellung hinweg", () => {
  expect(plusTage("2026-12-31", 1)).toBe("2027-01-01");
  expect(plusTage("2027-03-27", 2)).toBe("2027-03-29"); // Umstellung am 28.03.
  expect(tageZwischen("2027-03-27", "2027-03-29")).toBe(2);
});

it("beginnt die Woche am Montag", () => {
  expect(wochentag("2026-12-23")).toBe(2);
  expect(montag("2026-12-27")).toBe("2026-12-21");
  expect(montag("2026-12-21")).toBe("2026-12-21");
});

it("nimmt den Tag der Zeitzone, nicht den von UTC", () => {
  const kurzNachMitternacht = new Date("2026-12-23T23:30:00Z");
  expect(kalendertag(kurzNachMitternacht, "Europe/Berlin")).toBe("2026-12-24");
  expect(kalendertag(kurzNachMitternacht, "UTC")).toBe("2026-12-23");
});

it("schreibt Zeiten, Zeiträume und Geld lesbar", () => {
  expect(uhrzeit("08:15:00")).toBe("08:15");
  expect(uhrzeit(null)).toBe("");
  expect(formatZeitraum("2027-01-01", "2027-01-01", "de")).toBe("01.01.2027");
  expect(formatZeitraum("2027-01-01", "2027-01-05", "de")).toBe("01.01.2027 – 05.01.2027");
  expect(formatEuro(1459.8, "de").replace(/\s/g, " ")).toBe("1.459,80 €");
});
