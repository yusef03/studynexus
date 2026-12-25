import { act, fireEvent, screen, waitFor, within } from "@testing-library/react";
import { makeModule, mockApi, planEintrag, program } from "@/test/fixtures";
import { renderApp } from "@/test/render";
import type { PlanResponse } from "@/types/study";
import { StudyPlanBoard } from "../StudyPlanBoard";

type Ziehen = (e: { active: { id: string }; over: { id: string } | null }) => void;
const dnd: { start?: Ziehen; ende?: Ziehen } = {};
jest.mock("@dnd-kit/core", () => ({
  ...jest.requireActual("@dnd-kit/core"),
  DndContext: ({ children, onDragStart, onDragEnd }: { children: React.ReactNode; onDragStart: Ziehen; onDragEnd: Ziehen }) => {
    dnd.start = onDragStart;
    dnd.ende = onDragEnd;
    return children;
  },
  DragOverlay: ({ children }: { children: React.ReactNode }) => <div data-testid="gezogen">{children}</div>,
}));

const plan: PlanResponse = {
  aktuelles_semester: "2026W", start_semester: "2026S", ects_pro_semester: 30, regelstudienzeit: 2, abschluss_semester: "2027W", abschluss_fachsemester: 4,
  semester: [
    { semester: "2026S", fachsemester: 1, ects: 6, eintraege: [planEintrag({ student_module_id: "a", name: "Mechanik", status: "PASSED", note: 1.7, verschiebbar: false })] },
    { semester: "2026W", fachsemester: 2, ects: 6, eintraege: [planEintrag({ student_module_id: "b", name: "Optik", status: "REGISTERED", versuch_nummer: 2, pruefungs_datum: "2027-01-14", wiederholen_bis: "2026W" })] },
    { semester: "2027S", fachsemester: 3, ects: 12, eintraege: [
      planEintrag({ student_module_id: "c", name: "Laser", hinweise: ["ANGEBOT", "FRIST"] }),
      planEintrag({ student_module_id: null, name: null, kuerzel: null, offene_wahl: true, verschiebbar: false }),
    ] },
  ],
  ohne_platz: [],
};
const gruppen = [{ semester: "2027S", fachsemester: 3, modules: [makeModule({ id: "c", module: { name: "Laser" } })] }];
const routen = { "GET /api/me/plan": plan, "GET /api/me/program": program, "GET /api/me/modules": gruppen };
const spalte = (name: string) => screen.getByRole("region", { name });

it("zeigt Verlauf, Hinweise und den voraussichtlichen Abschluss", async () => {
  mockApi(routen);
  renderApp(<StudyPlanBoard />);
  expect(await screen.findByText("WiSe 2027/28, 4. Semester")).toBeInTheDocument();
  expect(screen.getByText("2 Semester mehr als die Regelstudienzeit (2)")).toBeInTheDocument();
  expect(within(spalte("SoSe 2026")).getByText("PHY-1 · Bestanden · 1,7")).toBeInTheDocument();
  expect(within(spalte("WiSe 2026/27")).getByText("2. Semester · läuft gerade")).toBeInTheDocument();
  expect(within(spalte("WiSe 2026/27")).getByText("PHY-1 · Angemeldet · 2. Versuch · 14.01.")).toBeInTheDocument();
  expect(screen.getByText("Wiederholen bis WiSe 2026/27")).toBeInTheDocument();
  const sommer = within(spalte("SoSe 2027"));
  expect(sommer.getByText("Läuft normalerweise im anderen Semester")).toBeInTheDocument();
  expect(sommer.getByText("Zu spät für die Wiederholung")).toBeInTheDocument();
  expect(sommer.getByText("Wahlpflichtmodul, noch offen")).toBeInTheDocument();
  expect(screen.queryByLabelText("Mechanik verschieben")).not.toBeInTheDocument();
});

it("legt ein gezogenes Modul im neuen Semester fest", async () => {
  const api = mockApi({ ...routen, "PUT /api/me/modules/c": makeModule() });
  renderApp(<StudyPlanBoard />);
  fireEvent.click(await screen.findByRole("button", { name: "Semester" }));
  act(() => dnd.start!({ active: { id: "c" }, over: null }));
  expect(within(screen.getByTestId("gezogen")).getByText("Laser")).toBeInTheDocument();
  act(() => dnd.ende!({ active: { id: "c" }, over: { id: "2027W" } }));
  // Sofort sichtbar, noch bevor das Backend neu gerechnet hat
  await waitFor(() => expect(within(spalte("WiSe 2027/28")).getByText("Laser")).toBeInTheDocument());
  await waitFor(() => expect(api.body("PUT")).toEqual({ semester: "2027W" }));
});

it("tut nichts, wenn das Modul liegen bleibt, und zeigt Fehler", async () => {
  const api = mockApi({ ...routen, "PUT /api/me/modules/c": new Error("Geht nicht") });
  renderApp(<StudyPlanBoard />);
  await screen.findByText("Laser");
  act(() => dnd.ende!({ active: { id: "c" }, over: { id: "2027S" } }));
  act(() => dnd.ende!({ active: { id: "c" }, over: null }));
  expect(api.called("PUT")).toBe(false);
  act(() => dnd.ende!({ active: { id: "c" }, over: { id: "2026W" } }));
  expect(await screen.findByRole("alert")).toHaveTextContent("Geht nicht");
  expect(within(spalte("SoSe 2027")).getByText("Laser")).toBeInTheDocument();
});

it("ändert das Tempo und plant neu", async () => {
  const api = mockApi({ ...routen, "PUT /api/me/program": program, "POST /api/me/plan/zuruecksetzen": {} });
  renderApp(<StudyPlanBoard />);
  fireEvent.change(await screen.findByLabelText("Tempo"), { target: { value: "18" } });
  await waitFor(() => expect(api.body("PUT")).toEqual({ exam_regulation_id: "er-1", start_semester: "2024W", ects_pro_semester: 18 }));
  fireEvent.click(screen.getByText("Neu planen"));
  await waitFor(() => expect(api.urls("POST")).toEqual(["/api/me/plan/zuruecksetzen"]));
});

it("öffnet das Modul und sagt, was keinen Platz findet", async () => {
  mockApi({ ...routen, "GET /api/me/plan": { ...plan, abschluss_semester: null, abschluss_fachsemester: null, ohne_platz: [planEintrag({ name: "Seminar" })] } });
  renderApp(<StudyPlanBoard />);
  expect(await screen.findByText(/Kein passendes Semester gefunden für: Seminar/)).toBeInTheDocument();
  expect(screen.getByText("Noch nicht berechenbar")).toBeInTheDocument();
  fireEvent.click(screen.getByText("Laser"));
  expect(await screen.findByRole("dialog", { name: "Laser" })).toBeInTheDocument();
});
