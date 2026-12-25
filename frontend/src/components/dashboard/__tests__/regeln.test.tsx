import { screen } from "@testing-library/react";
import { MilestoneWidget } from "../MilestoneWidget";
import { POUebersicht } from "../POUebersicht";
import { makeModule, mockApi, program } from "@/test/fixtures";
import { renderApp } from "@/test/render";

const meilensteine = [
  { key: "a", name: { de: "Grundstudium" }, art: "BESTANDEN", erfuellt: true, semester: [1], module: [], mindest_ects: null },
  { key: "b", name: { de: "Abschlussarbeit" }, art: "ZULASSUNG", erfuellt: false, semester: [1, 2], module: ["Statistik"], mindest_ects: 100 },
  { key: "c", name: { de: "Seminar" }, art: "ZULASSUNG", erfuellt: true, semester: [], module: [], mindest_ects: null },
];
const api = {
  "GET /api/me/stats": { erreichte_ects: 25, meilensteine },
  "GET /api/me/program": program,
  "GET /api/exam-regulations/er-1/modules": [{
    semester: 1,
    modules: [
      makeModule().module,
      makeModule({ module_id: "x", module: { name: "Abschlussarbeit", kuerzel: "PHY-7", max_versuche: 2, ist_benotet: false } }).module,
    ],
  }],
};

it("MilestoneWidget zeigt Anforderungen und ECTS-Stand", async () => {
  mockApi(api);
  renderApp(<MilestoneWidget />);
  expect(await screen.findByText("Grundstudium")).toBeInTheDocument();
  expect(screen.getByText("Alle Prüfungen aus den Semestern 1, 2 · Statistik bestanden · mindestens 100 ECTS")).toBeInTheDocument();
  expect(screen.getByText("25 / 100 ECTS")).toBeInTheDocument();
});

it("MilestoneWidget bleibt ohne Meilensteine weg", async () => {
  mockApi({ "GET /api/me/stats": { meilensteine: [] } });
  const { container } = renderApp(<MilestoneWidget />);
  await new Promise((r) => setTimeout(r, 20));
  expect(container).toBeEmptyDOMElement();
});

it("Prüfungsordnung baut sich komplett aus den Daten auf", async () => {
  mockApi(api);
  renderApp(<POUebersicht />);
  expect(await screen.findByText("Physik (B.Sc.) · 2030")).toBeInTheDocument();
  for (const text of [
    "1,0 · 2,0", "3,0 · 4,0 · 5,0 · 6,0", "Bestanden ist alles bis einschließlich 4,0.",
    "Jede Modulnote zählt nach ihren ECTS-Punkten.", "Gerundet wird auf 2 Nachkommastellen.",
    "Jede Prüfung hat 4 Versuche.", "Wiederholungen müssen innerhalb von 9 Monaten stattfinden.",
    "Davon mindestens 1 × Laborfach.", "Ein Hinweis",
  ]) expect(await screen.findByText(text)).toBeInTheDocument();
  expect(await screen.findByText("Abschlussarbeit: 2 Versuche.")).toBeInTheDocument();
  expect(screen.getByText("Unbenotet: PHY-7")).toBeInTheDocument();
  expect(screen.getByRole("link", { name: /PO Physik/ })).toHaveAttribute("href", "https://example.org/po");
  expect(document.body.textContent).not.toMatch(/BIN|134/);
});

it("Prüfungsordnung warnt, wenn kein Regelwerk hinterlegt ist", async () => {
  mockApi({ ...api, "GET /api/me/program": { ...program, regelwerk_hinterlegt: false } });
  renderApp(<POUebersicht />, "en");
  expect(await screen.findByText(/No rules are stored/)).toBeInTheDocument();
});
