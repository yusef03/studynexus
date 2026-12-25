import { fireEvent, screen, waitFor, within } from "@testing-library/react";
import { ModuleList } from "../ModuleList";
import { makeModule, mockApi, program } from "@/test/fixtures";
import { renderApp } from "@/test/render";

const GROUPS = "GET /api/me/modules";
const base = { "GET /api/me/program": program, "GET /api/exam-regulations/er-1/modules": [] };

const container = makeModule({
  id: "sm-9", module_id: "mod-9", ist_abgeleitet: true, faecher_bestanden: 1, faecher_noetig: 2,
  module: { name: "Freie Fächer", kuerzel: "PHY-9" },
});
const subject = makeModule({ id: "sm-10", module_id: null, custom_name: "Optiklabor", custom_ects: 3, parent_module_id: "mod-9" });

describe("ModuleList", () => {
  it("zeigt Module mit Kürzel, Note, Prüfungsart und Überschriften", async () => {
    mockApi({
      ...base,
      [GROUPS]: [
        { semester: "2024W", fachsemester: 1, modules: [makeModule({ status: "PASSED", note: 2.3, zaehlt_fuer_abschluss: true })] },
        { semester: null, fachsemester: null, modules: [makeModule({ id: "sm-2", module_id: "mod-2", module: { name: "Optik", kuerzel: null } })] },
      ],
    });
    renderApp(<ModuleList />);
    expect(screen.getByText("Module werden geladen…")).toBeInTheDocument();
    expect(await screen.findByText("WiSe 2024/25")).toBeInTheDocument();
    expect(screen.getByText("Noch ohne Platz")).toBeInTheDocument();
    expect(screen.getByText("PHY-1")).toBeInTheDocument();
    expect(screen.getByText("2,3")).toBeInTheDocument();
    expect(await screen.findAllByText("Klausur")).toHaveLength(2);
  });

  it("stellt eigene Fächer unter ihr Sammelmodul", async () => {
    mockApi({ ...base, [GROUPS]: [{ semester: "2026W", fachsemester: 5, modules: [container] }, { semester: null, fachsemester: null, modules: [subject] }] });
    renderApp(<ModuleList />);
    const section = (await screen.findByText("WiSe 2026/27")).closest("section")!;
    expect(within(section).getByText("Optiklabor")).toBeInTheDocument();
    expect(within(section).getByText("1 von 2 Fächern bestanden")).toBeInTheDocument();
    expect(screen.queryByText("Noch ohne Platz")).not.toBeInTheDocument();
  });

  it("macht Fehlversuche und nicht zählende Module sichtbar", async () => {
    mockApi({
      ...base,
      [GROUPS]: [{
        semester: "2026W", fachsemester: 5,
        modules: [
          makeModule({ id: "a", status: "FAILED", fehlversuche: 2 }),
          makeModule({ id: "b", module_id: "b", status: "FAILED", fehlversuche: 4, endgueltig_nicht_bestanden: true }),
          makeModule({ id: "c", module_id: "c", status: "PASSED", note: 1 }),
        ],
      }],
    });
    renderApp(<ModuleList />);
    expect(await screen.findByText("2 von 4 Versuchen verbraucht")).toBeInTheDocument();
    expect(screen.getByText("endgültig nicht bestanden")).toBeInTheDocument();
    expect(screen.getByText("zählt nicht für den Abschluss")).toBeInTheDocument();
    expect(screen.getByText("5. Semester · läuft gerade")).toBeInTheDocument();
  });

  it("öffnet und schließt die Dialoge", async () => {
    mockApi({ ...base, [GROUPS]: [{ semester: "2024W", fachsemester: 1, modules: [makeModule()] }], "PUT /api/me/modules/sm-1": makeModule() });
    renderApp(<ModuleList />);
    fireEvent.click(await screen.findByText("Modul hinzufügen"));
    expect(screen.getByRole("dialog")).toHaveTextContent("Modul hinzufügen");
    fireEvent.click(screen.getByText("Abbrechen"));
    fireEvent.click(screen.getByText("Mechanik"));
    expect(screen.getByRole("dialog", { name: "Mechanik" })).toBeInTheDocument();
    fireEvent.click(screen.getByText("Speichern"));
    await waitFor(() => expect(screen.queryByRole("dialog")).not.toBeInTheDocument());
  });

  it("meldet leere Listen und Ladefehler", async () => {
    mockApi({ ...base, [GROUPS]: [] });
    const { unmount } = renderApp(<ModuleList />);
    expect(await screen.findByText("Keine Module vorhanden")).toBeInTheDocument();
    unmount();
    mockApi(base);
    renderApp(<ModuleList />);
    expect(await screen.findByText("Fehler beim Laden der Module")).toBeInTheDocument();
  });
});
