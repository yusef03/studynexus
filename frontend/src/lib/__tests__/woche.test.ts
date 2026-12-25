import type { SemesterInfo, Termin } from "@/types/kalender";
import { termin } from "@/test/fixtures";
import { nebeneinander, sichtbareTage, stundenBereich, wocheImSemester } from "../woche";

const MONTAG = "2027-01-11";
const um = (von: string, bis: string | null, rest: Partial<Termin> = {}) => termin({ datum: MONTAG, von, bis, ...rest });

it("zeigt das Wochenende nur, wenn dort etwas liegt", () => {
  expect(sichtbareTage(MONTAG, [])).toHaveLength(5);
  expect(sichtbareTage(MONTAG, [termin({ datum: "2027-01-16" })])).toHaveLength(6);
  // Eine Frist über das Wochenende allein braucht keine zwei leeren Spalten
  expect(sichtbareTage(MONTAG, [termin({ datum: "2027-01-10", bis_datum: "2027-01-20" })])).toHaveLength(5);
});

it("passt die Stunden an frühe und späte Termine an", () => {
  expect(stundenBereich([])).toEqual({ von: 8, bis: 18 });
  expect(stundenBereich([um("07:30", "09:00"), um("18:00", "20:15")])).toEqual({ von: 7, bis: 21 });
  expect(stundenBereich([um("23:30", null)])).toEqual({ von: 8, bis: 24 });
});

it("legt nur Termine nebeneinander, die sich überschneiden", () => {
  const plaetze = nebeneinander([um("10:00", "11:30", { id: "b" }), um("08:00", "10:00", { id: "a" }), um("11:00", "12:00", { id: "c" }), um("12:00", "13:00", { id: "d" })]);
  expect(plaetze.map((p) => [p.termin.id, p.spur, p.spuren])).toEqual([["a", 0, 1], ["b", 0, 2], ["c", 1, 2], ["d", 0, 1]]);
});

it("zählt Vorlesungswochen und erkennt die vorlesungsfreie Zeit", () => {
  const winter: SemesterInfo = {
    code: "2026W", von: "2026-09-01", bis: "2027-02-28", vorlesung_von: "2026-09-23", vorlesung_bis: "2027-01-09", vorlaeufig: false, quelle: null,
  };
  expect(wocheImSemester("2026-09-21", [winter])?.woche).toBe(1);
  expect(wocheImSemester("2026-10-05", [winter])?.woche).toBe(3);
  expect(wocheImSemester("2027-01-11", [winter])).toEqual({ info: winter, woche: null });
  expect(wocheImSemester("2027-06-07", [winter])).toBeNull();
});
