import { semesterLabel, semesterPlus, startSemesterOptionen } from "../semesterUtils";

it.each([
  ["2026W", "de", "WiSe 2026/27"], ["2027S", "de", "SoSe 2027"], ["2026W", "en", "Winter 2026/27"], ["2027S", "en", "Summer 2027"],
  ["1999W", "de", "WiSe 1999/00"],
])("%s heißt auf %s %s", (code, locale, text) => expect(semesterLabel(code, locale)).toBe(text));

it.each([["2026W", 1, "2027S"], ["2027S", 1, "2027W"], ["2024W", 7, "2028S"], ["2027S", -1, "2026W"], ["2026W", 0, "2026W"]])(
  "%s plus %i ist %s", (code, n, ergebnis) => expect(semesterPlus(code, n)).toBe(ergebnis),
);

it("bietet Startsemester vom nächsten Jahr zehn Jahre zurück an", () => {
  const optionen = startSemesterOptionen(new Date("2026-12-23"));
  expect(optionen.slice(0, 3)).toEqual(["2027S", "2026W", "2026S"]);
  expect(optionen).toHaveLength(20);
});
