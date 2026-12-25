import { act, fireEvent, screen, waitFor, within } from "@testing-library/react";
import { makeModule, mockApi } from "@/test/fixtures";
import { renderApp } from "@/test/render";
import type { Task } from "@/types/task";
import { KanbanBoard } from "../KanbanBoard";

type Ziehen = (e: { active: { id: string }; over: { id: string } | null }) => void;
const dnd: { start?: Ziehen; ende?: Ziehen } = {};
jest.mock("@dnd-kit/core", () => ({
  ...jest.requireActual("@dnd-kit/core"),
  DndContext: ({ children, onDragStart, onDragEnd }: { children: React.ReactNode; onDragStart: Ziehen; onDragEnd: Ziehen }) => {
    dnd.start = onDragStart;
    dnd.ende = onDragEnd;
    return children;
  },
  DragOverlay: () => null,
}));

const task: Task = {
  id: "t-1", user_id: "u-1", title: "Protokoll", description: "Versuch 3", status: "TODO", priority: "HIGH", due_date: new Date("2027-01-15T23:59:00").toISOString(),
  module_id: "sm-1", is_submission: true, created_at: "", updated_at: "",
};
const routen = { "GET /api/mission/tasks": [task], "GET /api/me/modules": [{ semester: "2026W", fachsemester: 5, modules: [makeModule()] }] };

it("zeigt Aufgaben mit Modul, Priorität und Frist", async () => {
  mockApi(routen);
  renderApp(<KanbanBoard />);
  const offen = within(await screen.findByRole("region", { name: "Offen" }));
  for (const text of ["Protokoll", "Hoch", "Abgabe", "15.01."]) expect(offen.getByText(text)).toBeInTheDocument();
  expect(await offen.findByText("Mechanik")).toBeInTheDocument();
});

it("verschiebt Aufgaben in eine andere Spalte", async () => {
  const api = mockApi({ ...routen, "PUT /api/mission/tasks/t-1": task });
  renderApp(<KanbanBoard />);
  await screen.findByText("Protokoll");
  act(() => dnd.start!({ active: { id: "t-1" }, over: null }));
  act(() => dnd.ende!({ active: { id: "t-1" }, over: { id: "DONE" } }));
  await waitFor(() => expect(api.body("PUT")).toEqual({ status: "DONE" }));
});

it("speichert neue Abgaben mit Frist bis zum Ende des Tages", async () => {
  const api = mockApi({ ...routen, "POST /api/mission/tasks": task });
  renderApp(<KanbanBoard />);
  fireEvent.click(await screen.findByText("Neue Aufgabe"));
  fireEvent.change(screen.getByLabelText("Titel"), { target: { value: "Übung 4" } });
  fireEvent.change(screen.getByLabelText("Fällig am"), { target: { value: "2027-01-20" } });
  fireEvent.click(screen.getByLabelText("Ist eine Abgabe"));
  fireEvent.click(screen.getByText("Speichern"));
  await waitFor(() => expect(screen.queryByRole("dialog")).not.toBeInTheDocument());
  expect(api.body("POST")).toEqual({
    title: "Übung 4", description: null, status: "TODO", priority: "MEDIUM", module_id: null, is_submission: true, due_date: new Date("2027-01-20T23:59:00").toISOString(),
  });
});

it("bearbeitet und löscht Aufgaben, ohne das Datum zu verschieben", async () => {
  const api = mockApi({ ...routen, "PUT /api/mission/tasks/t-1": new Error("Geht nicht"), "DELETE /api/mission/tasks/t-1": {} });
  renderApp(<KanbanBoard />);
  fireEvent.click(await screen.findByText("Protokoll"));
  expect(screen.getByLabelText("Fällig am")).toHaveValue("2027-01-15");
  fireEvent.click(screen.getByText("Speichern"));
  expect(await screen.findByRole("alert")).toHaveTextContent("Geht nicht");
  expect(api.body("PUT").due_date).toBe(task.due_date);
  fireEvent.click(screen.getByText("Löschen"));
  await waitFor(() => expect(api.called("DELETE")).toBe(true));
});

it("meldet Ladefehler", async () => {
  mockApi({});
  renderApp(<KanbanBoard />);
  expect(await screen.findByRole("alert")).toHaveTextContent("konnten nicht geladen werden");
});
