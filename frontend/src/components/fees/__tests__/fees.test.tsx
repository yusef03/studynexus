import { fireEvent, screen, waitFor, within } from "@testing-library/react";
import { mockApi } from "@/test/fixtures";
import { renderApp } from "@/test/render";
import type { Beitraege, Beitrag } from "@/types/beitrag";
import { FeeReminder } from "../FeeReminder";
import { FeesOverview } from "../FeesOverview";

const leer: Beitrag = { semester: "2026S", fachsemester: 1, posten: [], summe: 0, bezahlt: false, herkunft: "FEHLT", rueckmeldung_von: null, rueckmeldung_bis: null, quelle: null };
const daten: Beitraege = {
  aktuelles_semester: "2026W", gesamt_bezahlt: 300.5,
  semester: [
    leer,
    { ...leer, semester: "2026W", fachsemester: 2, posten: [{ name: "Semesterbeitrag", betrag: "300.50" }], summe: 300.5, bezahlt: true, herkunft: "EIGEN" },
    { ...leer, semester: "2027S", fachsemester: 3, posten: [{ name: "Ticket", betrag: "200.00" }, { name: "Verwaltung", betrag: "75.00" }], summe: 275, herkunft: "HOCHSCHULE", rueckmeldung_von: "2027-01-05", rueckmeldung_bis: "2027-01-31" },
  ],
};
const ROUTE = "GET /api/me/beitraege";
const text = () => document.body.textContent!.replace(/\s/g, " ");

it("zeigt Beträge, Posten, Herkunft und Frist", async () => {
  mockApi({ [ROUTE]: daten });
  renderApp(<FeesOverview />);
  expect(await screen.findByText("SoSe 2027")).toBeInTheDocument();
  for (const teil of ["Bisher bezahlt: 300,50 €", "275,00 €", "Ticket200,00 €", "2. Semester · läuft gerade", "Betrag der Hochschule · Rückmeldung 05.01.2027 – 31.01.2027", "von dir eingetragen", "noch kein Betrag bekannt"]) {
    expect(text()).toContain(teil);
  }
});

it("trägt einen eigenen Beitrag mit mehreren Posten ein", async () => {
  const api = mockApi({ [ROUTE]: daten, "PUT /api/me/beitraege/2026S": {} });
  renderApp(<FeesOverview />);
  fireEvent.click(await screen.findByLabelText("Beitrag SoSe 2026 bearbeiten"));
  const dialog = within(screen.getByRole("dialog"));
  fireEvent.change(dialog.getByLabelText("Betrag in Euro"), { target: { value: "280.10" } });
  fireEvent.click(dialog.getByText("Posten hinzufügen"));
  fireEvent.click(dialog.getByText("Posten hinzufügen"));
  fireEvent.click(dialog.getAllByLabelText("Posten entfernen")[2]);
  fireEvent.change(dialog.getAllByLabelText("Posten")[1], { target: { value: "Säumnis" } });
  fireEvent.change(dialog.getAllByLabelText("Betrag in Euro")[1], { target: { value: "5" } });
  fireEvent.click(dialog.getByLabelText("Bezahlt"));
  fireEvent.click(dialog.getByText("Speichern"));
  await waitFor(() => expect(screen.queryByRole("dialog")).not.toBeInTheDocument());
  expect(api.body("PUT")).toEqual({ posten: [{ name: "Semesterbeitrag", betrag: "280.10" }, { name: "Säumnis", betrag: "5" }], bezahlt: true });
});

it("löscht eigene Angaben und zeigt Fehler", async () => {
  const api = mockApi({ [ROUTE]: daten, "DELETE /api/me/beitraege/2026W": {}, "PUT /api/me/beitraege/2026W": new Error("Ungültig") });
  renderApp(<FeesOverview />);
  fireEvent.click(await screen.findByLabelText("Beitrag WiSe 2026/27 bearbeiten"));
  fireEvent.click(screen.getByText("Speichern"));
  expect(await screen.findByRole("alert")).toHaveTextContent("Ungültig");
  fireEvent.click(screen.getByText("Eigene Angaben löschen"));
  await waitFor(() => expect(api.called("DELETE")).toBe(true));
});

it.each([
  ["2027-01-04", null], ["2027-01-05", "läuft bis 31.01.2027"], ["2027-01-31", "läuft bis 31.01.2027"], ["2027-02-01", "ist seit 31.01.2027 vorbei"], ["2027-04-01", null],
])("erinnert am %s passend", async (heute, erwartet) => {
  mockApi({ [ROUTE]: daten });
  renderApp(<FeeReminder heute={heute} />);
  await new Promise((r) => setTimeout(r, 20));
  if (erwartet) expect(text()).toContain(erwartet);
  else expect(document.querySelector('[role="status"],[role="alert"]')).toBeNull();
});

it("erinnert nicht mehr, wenn bezahlt ist, und meldet Ladefehler", async () => {
  mockApi({ [ROUTE]: { ...daten, semester: daten.semester.map((b) => ({ ...b, bezahlt: true })) } });
  const { container, unmount } = renderApp(<FeeReminder heute="2027-01-10" />);
  await new Promise((r) => setTimeout(r, 20));
  expect(container).toBeEmptyDOMElement();
  unmount();
  mockApi({});
  renderApp(<FeesOverview />);
  expect(await screen.findByRole("alert")).toBeInTheDocument();
});
