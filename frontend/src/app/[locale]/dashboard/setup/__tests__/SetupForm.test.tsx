import { fireEvent, screen, waitFor } from "@testing-library/react";
import { hochschulen, mockApi, program } from "@/test/fixtures";
import { router } from "@/test/navigation";
import { renderApp } from "@/test/render";
import type { ImportErgebnis } from "@/types/import";
import { SetupForm } from "../SetupForm";

jest.mock("next/navigation", () => jest.requireActual("@/test/navigation"));
beforeEach(() => jest.clearAllMocks());

const zeile = { kuerzel: null, status: null, note: null, fehlversuche: 0, semester: null, datum: null, betrag: null };
const notenspiegel: ImportErgebnis = {
  art: "NOTENSPIEGEL", angewendet: false, studiengang: "Physik (B.Sc.)", po_version: "2030", start_semester: "2024W",
  zeilen: [
    { ...zeile, name: "Mechanik", aktion: "NEU", status: "PASSED", note: 2.3, fehlversuche: 1, semester: "2025S" },
    { ...zeile, name: "Sternkunde", aktion: "UNBEKANNT" },
  ],
};
const zeige = (email = "a@stud.example.org", neu = true) => renderApp(<SetupForm locale="de" email={email} neu={neu} />);
const datei = () => new File(["%PDF"], "noten.pdf", { type: "application/pdf" });
const waehleDatei = async () =>
  fireEvent.change(await screen.findByLabelText("PDF hierher ziehen oder auswählen"), { target: { files: [datei()] } });

describe("aus dem PDF", () => {
  it("zeigt erst eine Vorschau und übernimmt nach Bestätigung", async () => {
    const routen: Record<string, unknown> = {
      ...hochschulen, "POST /api/me/import?anwenden=false": notenspiegel, "POST /api/me/import?anwenden=true": { ...notenspiegel, angewendet: true },
    };
    const api = mockApi(routen);
    zeige();
    await waehleDatei();
    expect(await screen.findByText("Physik (B.Sc.) · 2030 · Beginn WiSe 2024/25")).toBeInTheDocument();
    expect(screen.getByText("Bestanden · 2,3 · 1 Fehlversuch · SoSe 2025")).toBeInTheDocument();
    expect(screen.getByText("nicht erkannt")).toBeInTheDocument();
    expect(api.urls("POST")).toEqual(["/api/me/import?anwenden=false"]);

    routen["GET /api/me/program"] = program;
    fireEvent.click(screen.getByText("Übernehmen"));
    fireEvent.click(await screen.findByText("Fertig, zur Übersicht"));
    expect(api.urls("POST")).toContain("/api/me/import?anwenden=true");
    expect(screen.getByText("übernommen")).toBeInTheDocument();
    expect(router.push).toHaveBeenCalledWith("/de/dashboard");
  });

  it("ändert beim Abbrechen nichts und zeigt lesbare Fehler", async () => {
    const routen: Record<string, unknown> = { ...hochschulen, "POST /api/me/import?anwenden=false": notenspiegel };
    const api = mockApi(routen);
    zeige();
    await waehleDatei();
    fireEvent.click(await screen.findByText("Abbrechen"));
    routen["POST /api/me/import?anwenden=false"] = new Error("Das ist kein Notenspiegel.");
    await waehleDatei();
    expect(await screen.findByRole("alert")).toHaveTextContent("Das ist kein Notenspiegel.");
    expect(api.urls("POST")).not.toContain("/api/me/import?anwenden=true");
  });
});

describe("von Hand", () => {
  it("wählt vor, was eindeutig ist, und fragt nur den Rest", async () => {
    const api = mockApi({ ...hochschulen, "POST /api/me/program": program });
    zeige();
    fireEvent.click(await screen.findByText("Lieber von Hand auswählen"));
    await screen.findByText("Physik (B.Sc.)");
    expect(screen.getByLabelText("Hochschule")).toHaveValue("uni-1");
    expect(screen.getByLabelText("Fakultät")).toHaveValue("fac-1");
    expect(screen.getByLabelText("Studiengang")).toHaveValue("");
    expect(screen.getByText("Speichern")).toBeDisabled();
    const start = screen.getByLabelText<HTMLSelectElement>("Startsemester");
    const semester = start.options[4].value;
    fireEvent.change(start, { target: { value: semester } });
    fireEvent.change(screen.getByLabelText("Studiengang"), { target: { value: "p-1" } });
    // Die aktuelle Ordnung ist vorgewählt, das Startsemester bleibt stehen
    await waitFor(() => expect(screen.getByLabelText("Prüfungsordnung")).toHaveValue("er-1"));
    fireEvent.click(screen.getByText("Speichern"));
    await waitFor(() => expect(router.push).toHaveBeenCalledWith("/de/dashboard"));
    expect(api.body("POST")).toEqual({ exam_regulation_id: "er-1", start_semester: semester });
  });

  it("setzt beim Wechsel zurück, was davon abhängt", async () => {
    mockApi(hochschulen);
    zeige("a@stud.example.org", false);
    fireEvent.change(await waitFor(() => { const s = screen.getByLabelText("Studiengang"); expect(s).toBeEnabled(); return s; }), { target: { value: "p-1" } });
    await screen.findByText("2020");
    fireEvent.change(screen.getByLabelText("Prüfungsordnung"), { target: { value: "er-0" } });
    fireEvent.change(screen.getByLabelText("Studiengang"), { target: { value: "p-2" } });
    await waitFor(() => expect(screen.getByLabelText("Prüfungsordnung")).toHaveValue("er-2"));
  });

  it("kommt direkt, wenn die Hochschule keine PDFs unterstützt, und meldet Ladefehler", async () => {
    mockApi({ "GET /api/universities": [] });
    const { unmount } = zeige();
    expect(await screen.findByLabelText("Studiengang")).toBeInTheDocument();
    unmount();
    mockApi({});
    zeige();
    expect(await screen.findByRole("alert")).toHaveTextContent("Fehler beim Laden");
  });
});
