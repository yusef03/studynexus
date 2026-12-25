import de from "../../../messages/de.json";
import en from "../../../messages/en.json";

const keys = (o: object, prefix = ""): string[] =>
  Object.entries(o).flatMap(([k, v]) =>
    v && typeof v === "object" && !Array.isArray(v) ? keys(v, `${prefix}${k}.`) : [`${prefix}${k}`]);

it("Deutsch und Englisch haben dieselben Texte", () => {
  expect(keys(en).sort()).toEqual(keys(de).sort());
});
