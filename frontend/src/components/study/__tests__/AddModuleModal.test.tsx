import { fireEvent, screen, waitFor } from "@testing-library/react";
import { AddModuleModal } from "../AddModuleModal";
import { makeModule, mockApi, program } from "@/test/fixtures";
import { renderApp } from "@/test/render";
import type { StudentModuleResponse } from "@/types/study";

const CATALOG = "GET /api/exam-regulations/er-1/modules";
const POST = "POST /api/me/modules";
const wahl = (id: string, name: string) => makeModule({ module_id: id, module: { name, kuerzel: id, modul_typ: "WAHLPFLICHT" } });
const catalog = [{
  semester: 1,
  modules: [
    makeModule().module,
    wahl("W1", "Astrophysik").module,
    wahl("W2", "Laser").module,
    makeModule({ module_id: "mod-9", module: { name: "Freie Fächer", kuerzel: "PHY-9" } }).module,
  ],
}];

function open(studentModules: StudentModuleResponse[] = []) {
  const onClose = jest.fn();
  renderApp(<AddModuleModal program={program} studentModules={studentModules} onClose={onClose} />);
  return onClose;
}
const save = () => fireEvent.click(screen.getByRole("button", { name: "Hinzufügen" }));

describe("AddModuleModal", () => {
  it("bietet nur wählbare Module an, die noch fehlen", async () => {
    mockApi({ [CATALOG]: catalog });
    open([wahl("W1", "Astrophysik")]);
    expect(screen.getByText("Modulkatalog wird geladen…")).toBeInTheDocument();
    expect(await screen.findByText(/Laser/)).toBeInTheDocument();
    expect(screen.queryByText(/Astrophysik|Mechanik/)).not.toBeInTheDocument();
    expect(screen.getByText("1 von 3 gewählt")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Hinzufügen" })).toBeDisabled();
  });

  it("fügt ein Katalogmodul hinzu", async () => {
    const api = mockApi({ [CATALOG]: catalog, [POST]: {} });
    const onClose = open();
    fireEvent.change(await screen.findByLabelText("Modul"), { target: { value: "W2" } });
    save();
    await waitFor(() => expect(onClose).toHaveBeenCalled());
    expect(api.body("POST")).toEqual({ module_id: "W2" });
  });

  it("übernimmt einen Vorschlag samt ECTS und Bereich", async () => {
    const api = mockApi({ [CATALOG]: catalog, [POST]: {} });
    const onClose = open();
    fireEvent.click(await screen.findByText("Freie Fächer"));
    expect(screen.getByLabelText("ECTS-Punkte")).toHaveValue(4);
    expect(screen.getByText("Mindestens 1 × Laborfach ist Pflicht")).toBeInTheDocument();
    fireEvent.change(screen.getByLabelText("Vorschlag übernehmen"), { target: { value: "0" } });
    save();
    await waitFor(() => expect(onClose).toHaveBeenCalled());
    expect(api.body("POST")).toEqual({
      custom_name: "Optiklabor", custom_ects: 3, custom_ist_benotet: true, parent_module_id: "mod-9", kategorie: "LAB",
    });
  });

  it("legt ein freies Zusatzmodul an", async () => {
    const api = mockApi({ [CATALOG]: catalog, [POST]: {} });
    const onClose = open();
    fireEvent.click(await screen.findByText("Zusatzmodul"));
    fireEvent.change(screen.getByLabelText("Name des Fachs"), { target: { value: " Spanisch " } });
    expect(screen.getByRole("button", { name: "Hinzufügen" })).toBeDisabled();
    fireEvent.change(screen.getByLabelText("ECTS-Punkte"), { target: { value: "2" } });
    fireEvent.click(screen.getByLabelText("Benotet"));
    save();
    await waitFor(() => expect(onClose).toHaveBeenCalled());
    expect(api.body("POST")).toEqual({ custom_name: "Spanisch", custom_ects: 2, custom_ist_benotet: false });
  });

  it("sperrt nicht, wenn schon genug gewählt ist, sondern erklärt es", async () => {
    mockApi({ [CATALOG]: catalog });
    open(["A", "B", "C"].map((id) => ({ ...wahl(id, id), id })));
    expect(await screen.findByText(/zählen aber nur 3/)).toBeInTheDocument();
    expect(screen.getByLabelText("Modul")).toBeEnabled();
  });

  it("zeigt Fehler beim Laden und Speichern", async () => {
    mockApi({});
    open();
    expect(await screen.findByRole("alert")).toHaveTextContent("Fehler beim Laden");
    mockApi({ [CATALOG]: catalog, [POST]: new Error("Schon vorhanden") });
    open();
    fireEvent.change(await screen.findByLabelText("Modul"), { target: { value: "W2" } });
    fireEvent.click(screen.getAllByText("Hinzufügen")[1]);
    expect(await screen.findByText("Schon vorhanden")).toBeInTheDocument();
  });
});
