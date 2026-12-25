import { istHochschulEmail, vollstaendigeEmail } from "../email";
import { istAdmin, sicheresZiel } from "../session";
import { themeKlasse } from "../theme";

const token = (inhalt: object) => `x.${btoa(JSON.stringify(inhalt)).replace(/=+$/, "")}.y`;

it("liest das Admin-Merkmal und bleibt bei kaputten Tokens vorsichtig", () => {
  expect(istAdmin(token({ is_admin: true }))).toBe(true);
  for (const t of [token({ is_admin: false }), token({ is_admin: "true" }), "kaputt", "a.b.c", undefined]) expect(istAdmin(t)).toBe(false);
});

it.each([
  "https://boese.example", "//boese.example", "/de//boese.example", "/\\boese.example", "/de/\\boese.example", "javascript:alert(1)", "/fr/dashboard", "/de/x?y=1", "/de.boese", "", undefined,
])("leitet nach dem Anmelden nicht nach %s", (ziel) => expect(sicheresZiel(ziel, "/de/dashboard")).toBe("/de/dashboard"));

it("erlaubt eigene Seiten als Ziel", () => {
  expect(sicheresZiel("/de/dashboard/study-plan", "/x")).toBe("/de/dashboard/study-plan");
  expect(sicheresZiel("/en", "/x")).toBe("/en");
});

it("prüft die Endung ganz, nicht nur das Ende", () => {
  const endungen = ["stud.example.org"];
  expect(vollstaendigeEmail(" Anna.Test ", endungen)).toBe("anna.test@stud.example.org");
  expect(vollstaendigeEmail("anna", [...endungen, "example.org"])).toBe("anna");
  expect(istHochschulEmail("a@stud.example.org", endungen)).toBe(true);
  expect(istHochschulEmail("a@boese-stud.example.org", endungen)).toBe(false);
  expect(istHochschulEmail("a@stud.example.org.boese.example", endungen)).toBe(false);
});

it("setzt nur bekannte Farbklassen", () => {
  expect(themeKlasse("dark")).toBe("dark");
  expect(themeKlasse('x" onload="')).toBeUndefined();
});
