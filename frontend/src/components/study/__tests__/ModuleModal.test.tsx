import { fireEvent, screen, waitFor } from "@testing-library/react";
import { ModuleModal } from "../ModuleModal";
import { makeModule, mockApi, program } from "@/test/fixtures";
import { renderApp } from "@/test/render";
import type { StudentModuleResponse } from "@/types/study";

const PUT = "PUT /api/me/modules/sm-1";
const options = (label: RegExp) =>
  Array.from(screen.getByLabelText<HTMLSelectElement>(label).options).map((o) => o.textContent);

function open(sm: StudentModuleResponse, parentKuerzel: string | null = null) {
  const onClose = jest.fn();
  renderApp(<ModuleModal studentModule={sm} parentKuerzel={parentKuerzel} program={program} onClose={onClose} />);
  return onClose;
}
const setStatus = (value: string) => fireEvent.change(screen.getByLabelText("Status"), { target: { value } });
const save = () => fireEvent.click(screen.getByText("Speichern"));

describe("ModuleModal", () => {
  it("bietet nur Noten an, die laut Regelwerk zum Status passen", () => {
    open(makeModule());
    expect(screen.queryByLabelText("Note")).not.toBeInTheDocument();
    setStatus("PASSED");
    expect(options(/^Note$/)).toEqual(["Noch keine Note", "1,0", "2,0", "3,0", "4,0"]);
    setStatus("FAILED");
    expect(options(/^Note$/)).toEqual(["Noch keine Note", "5,0", "6,0"]);
  });

  it("speichert Status, Note und Fehlversuche", async () => {
    const api = mockApi({ [PUT]: makeModule() });
    const onClose = open(makeModule({ fehlversuche: 1 }));
    setStatus("FAILED");
    fireEvent.change(screen.getByLabelText("Note"), { target: { value: "5" } });
    save();
    await waitFor(() => expect(onClose).toHaveBeenCalled());
    expect(api.body("PUT")).toEqual({ status: "FAILED", note: 5, fehlversuche: 2 });
  });

  it("löscht die Note, wenn sie nicht mehr zum Status passt", async () => {
    const api = mockApi({ [PUT]: makeModule() });
    const onClose = open(makeModule({ status: "FAILED", note: 5, fehlversuche: 1 }));
    setStatus("PASSED");
    save();
    await waitFor(() => expect(onClose).toHaveBeenCalled());
    expect(api.body("PUT")).toEqual({ status: "PASSED", note: null });
  });

  it("warnt beim letzten Fehlversuch", () => {
    open(makeModule({ fehlversuche: 3 }));
    setStatus("FAILED");
    expect(screen.getByText(/endgültig nicht bestanden/)).toBeInTheDocument();
  });

  it("zeigt bei unbenoteten Modulen keine Note", () => {
    open(makeModule({ status: "PASSED", module: { ist_benotet: false } }));
    expect(screen.queryByLabelText("Note")).not.toBeInTheDocument();
    expect(screen.getByText("Dieses Modul ist unbenotet")).toBeInTheDocument();
  });

  it("lässt abgeleitete Module nicht direkt ändern", () => {
    open(makeModule({ ist_abgeleitet: true }));
    expect(screen.queryByLabelText("Status")).not.toBeInTheDocument();
    expect(screen.queryByText("Speichern")).not.toBeInTheDocument();
  });

  it("speichert Bereich und Anrechnung eines eigenen Fachs", async () => {
    const api = mockApi({ [PUT]: makeModule() });
    const onClose = open(
      makeModule({ module_id: null, custom_name: "Optik", parent_module_id: "p", status: "PASSED", note: 2 }), "PHY-9");
    fireEvent.change(screen.getByLabelText("Bereich"), { target: { value: "LAB" } });
    fireEvent.change(screen.getByLabelText("Zählt für den Abschluss"), { target: { value: "false" } });
    save();
    await waitFor(() => expect(onClose).toHaveBeenCalled());
    expect(api.body("PUT")).toEqual({ kategorie: "LAB", zaehlt: false });
  });

  it("entfernt Wahlmodule erst nach Rückfrage", async () => {
    const api = mockApi({ "DELETE /api/me/modules/sm-1": {} });
    const onClose = open(makeModule({ module: { modul_typ: "WAHLPFLICHT" } }));
    fireEvent.click(screen.getByText("Entfernen"));
    expect(api.called("DELETE")).toBe(false);
    fireEvent.click(screen.getByText("Wirklich entfernen?"));
    await waitFor(() => expect(onClose).toHaveBeenCalled());
  });

  it("bietet Entfernen für Pflichtmodule nicht an", () => {
    open(makeModule());
    expect(screen.queryByText("Entfernen")).not.toBeInTheDocument();
  });

  it("zeigt Fehler vom Backend und bleibt offen", async () => {
    mockApi({ [PUT]: new Error("Geht nicht") });
    const onClose = open(makeModule({ prerequisites_met: false }));
    expect(screen.getByText(/Voraussetzungen/)).toBeInTheDocument();
    setStatus("REGISTERED");
    save();
    expect(await screen.findByRole("alert")).toHaveTextContent("Geht nicht");
    expect(onClose).not.toHaveBeenCalled();
  });

  it("schickt nur, was sich geändert hat, und schließt sonst einfach", async () => {
    const api = mockApi({ [PUT]: makeModule() });
    const onClose = open(makeModule());
    save();
    expect(onClose).toHaveBeenCalled();
    expect(api.called("PUT")).toBe(false);
  });

  it("legt Semester und Prüfungstermin fest", async () => {
    const api = mockApi({ [PUT]: makeModule() });
    const onClose = open(makeModule({ geplant_fuer: "2027S" }));
    expect(options(/^Semester$/).slice(0, 2)).toEqual(["Automatisch (SoSe 2027)", "WiSe 2024/25 (1. Semester)"]);
    expect(screen.queryByLabelText("Datum")).not.toBeInTheDocument();
    setStatus("REGISTERED");
    for (const [feld, value] of [["Semester", "2026W"], ["Datum", "2027-01-14"], ["Beginn", "08:30"], ["Ende", "10:00"], ["Raum", "1H.0.01"], ["Prüfer/in", "Muster"]]) {
      fireEvent.change(screen.getByLabelText(feld), { target: { value } });
    }
    save();
    await waitFor(() => expect(onClose).toHaveBeenCalled());
    expect(api.body("PUT")).toEqual({
      status: "REGISTERED", semester: "2026W", pruefungs_datum: "2027-01-14", pruefung_von: "08:30", pruefung_bis: "10:00", pruefung_ort: "1H.0.01", pruefer: "Muster",
    });
  });

  it("räumt beim Abmelden den alten Termin weg", async () => {
    const api = mockApi({ [PUT]: makeModule() });
    const onClose = open(makeModule({ status: "REGISTERED", semester: "2026W", pruefungs_datum: "2027-01-14", pruefung_von: "08:30:00" }));
    setStatus("PLANNED");
    save();
    await waitFor(() => expect(onClose).toHaveBeenCalled());
    expect(api.body("PUT")).toEqual({ status: "PLANNED", semester: null, pruefungs_datum: null, pruefung_von: null });
  });

  it("erklärt Fristen und Verbesserung", () => {
    open(makeModule({ status: "FAILED", fehlversuche: 1, fehlversuch_semester: "2026S", wiederholen_bis: "2027S", verbesserung_moeglich: true, hinweise: ["FRIST"] }));
    expect(screen.getByText("Die Wiederholung muss spätestens im SoSe 2027 stattfinden.")).toBeInTheDocument();
    expect(screen.getByText("Zu spät für die Wiederholung")).toBeInTheDocument();
    expect(screen.getByText(/verbessern/)).toBeInTheDocument();
    expect(screen.getByLabelText("Zuletzt nicht bestanden im")).toHaveValue("2026S");
  });
});
