import { fireEvent, screen, waitFor, within } from "@testing-library/react";
import { makeModule, mockApi, program, termin } from "@/test/fixtures";
import { renderApp } from "@/test/render";
import type { Event } from "@/types/event";
import type { Kalender } from "@/types/kalender";
import { ScheduleBoard } from "../ScheduleBoard";

jest.mock("next/navigation", () => jest.requireActual("@/test/navigation"));

const HEUTE = "2027-01-12"; // Dienstag
const event: Event = {
  id: "e-1", user_id: "u-1", title: "Optik", event_type: "LECTURE", semester: "2026W", is_recurring: true, day_of_week: 1, event_date: null, intervall_wochen: 2,
  gueltig_ab: "2026-10-06", gueltig_bis: null, start_time: "10:00:00", end_time: "11:30:00", location: "1H.0.01", lecturer: null, is_hidden: false, module_id: null,
  created_at: "", updated_at: "",
};
const kalender: Kalender = {
  heute: HEUTE, aktuelles_semester: "2026W",
  semester: [{ code: "2026W", von: "2026-09-01", bis: "2027-02-28", vorlesung_von: "2026-09-21", vorlesung_bis: "2027-01-23", vorlaeufig: true, quelle: null }],
  termine: [
    termin({ id: "event-e-1", titel: { de: "Optik" }, datum: HEUTE, von: "10:00:00", bis: "11:30:00", ort: "1H.0.01", event_id: "e-1", event_type: "LECTURE" }),
    termin({ id: "pruefung-sm-1", art: "PRUEFUNG", titel: { de: "Mechanik" }, datum: "2027-01-14", von: "08:00:00", student_module_id: "sm-1" }),
    termin({ id: "frist-1", art: "FRIST", titel: { de: "Rückmeldung" }, datum: "2027-01-05", bis_datum: "2027-01-31" }),
    termin({ id: "aufgabe-t-1", art: "AUFGABE", titel: { de: "Protokoll" }, datum: "2027-01-15", von: "23:59:00" }),
    termin({ id: "event-e-2", titel: { de: "Verstecktes" }, datum: HEUTE, von: "12:00:00", bis: "13:00:00", event_id: "e-2", versteckt: true }),
  ],
};
const routen = {
  "GET /api/me/kalender?von=2027-01-11&bis=2027-01-17": kalender,
  "GET /api/mission/events": [event], "GET /api/mission/tasks": [],
  "GET /api/me/modules": [{ semester: "2026W", fachsemester: 5, modules: [makeModule({ status: "REGISTERED" })] }], "GET /api/me/program": program,
};
const setze = (label: string | RegExp, value: string) => fireEvent.change(screen.getByLabelText(label), { target: { value } });

it("zeigt die Woche mit Vorlesungen, Prüfungen, Fristen und Abgaben", async () => {
  mockApi(routen);
  renderApp(<ScheduleBoard heute={HEUTE} />);
  // je einmal im Raster und in der Handy-Liste
  expect(await screen.findAllByText("Optik")).toHaveLength(2);
  expect(screen.getAllByText("Prüfung: Mechanik")).toHaveLength(2);
  expect(screen.getAllByText("Fällig: Protokoll")).toHaveLength(2);
  expect(screen.getAllByText("Rückmeldung")).toHaveLength(2);
  expect(screen.getByText("11.01.2027 – 17.01.2027")).toBeInTheDocument();
  expect(screen.getByText("WiSe 2026/27 · 17. Vorlesungswoche · Termine vorläufig")).toBeInTheDocument();
  expect(screen.queryByText("Verstecktes")).not.toBeInTheDocument();
  fireEvent.click(screen.getByLabelText("Ausgeblendete Termine zeigen"));
  expect(screen.getAllByText("Verstecktes")).toHaveLength(2);
  expect(screen.getByRole("link", { name: "Export" })).toHaveAttribute("href", "/api/me/kalender/export.ics?sprache=de");
});

it("blättert durch die Wochen", async () => {
  const api = mockApi({ ...routen, "GET /api/me/kalender?von=2027-01-18&bis=2027-01-24": { ...kalender, termine: [] } });
  renderApp(<ScheduleBoard heute={HEUTE} />);
  await screen.findAllByText("Optik");
  fireEvent.click(screen.getByLabelText("Nächste Woche"));
  expect(await screen.findByText("Diese Woche ist nichts eingetragen.")).toBeInTheDocument();
  fireEvent.click(screen.getByRole("button", { name: "Heute" }));
  expect(await screen.findAllByText("Optik")).toHaveLength(2);
  expect(api.called("POST")).toBe(false);
});

it("öffnet bei einer Prüfung das Modul", async () => {
  mockApi(routen);
  renderApp(<ScheduleBoard heute={HEUTE} />);
  fireEvent.click((await screen.findAllByText("Prüfung: Mechanik"))[0]);
  expect(await screen.findByRole("dialog", { name: "Mechanik" })).toBeInTheDocument();
});

it("ändert einen Termin und fragt bei Überschneidungen nach", async () => {
  const api = mockApi(routen);
  const normal = global.fetch;
  global.fetch = jest.fn(async (url: string, init?: RequestInit) =>
    url === "/api/mission/events/e-1?force=false"
      ? { ok: false, status: 409, json: async () => ({ detail: "Konflikt|COLLISION|Laser" }) }
      : url === "/api/mission/events/e-1?force=true" ? { ok: true, status: 200, json: async () => event } : normal(url, init)) as unknown as typeof fetch;
  renderApp(<ScheduleBoard heute={HEUTE} />);
  fireEvent.click((await screen.findAllByText("Optik"))[0]);
  const dialog = within(await screen.findByRole("dialog", { name: "Termin bearbeiten" }));
  expect(dialog.getByLabelText("Rhythmus")).toHaveValue("2");
  expect(dialog.getByLabelText("Von")).toHaveValue("10:00");
  fireEvent.click(dialog.getByText("Speichern"));
  expect(await dialog.findByText("Überschneidet sich mit „Laser“.")).toBeInTheDocument();
  // Neue Zeit, neue Prüfung: Die alte Warnung gilt nicht mehr
  setze("Von", "09:00");
  expect(await dialog.findByText("Speichern")).toBeInTheDocument();
  fireEvent.click(dialog.getByText("Speichern"));
  fireEvent.click(await dialog.findByText("Trotzdem speichern"));
  await waitFor(() => expect(screen.queryByRole("dialog")).not.toBeInTheDocument());
  expect(api.called("DELETE")).toBe(false);
});

it("legt neue Termine an, einmalig und wiederkehrend", async () => {
  const api = mockApi({ ...routen, "POST /api/mission/events?force=false": event });
  renderApp(<ScheduleBoard heute={HEUTE} />);
  await screen.findAllByText("Optik");
  fireEvent.click(screen.getByRole("button", { name: "Termin" }));
  expect(screen.getByLabelText("Wochentag")).toHaveValue("1");
  await screen.findByRole("option", { name: "Mechanik" });
  setze("Modul", "sm-1");
  expect(screen.getByLabelText("Titel")).toHaveValue("Mechanik");
  setze("Rhythmus", "2");
  expect(screen.getByLabelText("Erster Termin ab")).toHaveValue(HEUTE);
  fireEvent.click(screen.getByText("Speichern"));
  await waitFor(() => expect(screen.queryByRole("dialog")).not.toBeInTheDocument());
  expect(api.body("POST")).toMatchObject({
    title: "Mechanik", module_id: "sm-1", is_recurring: true, day_of_week: 1, event_date: null, semester: "2026W", intervall_wochen: 2, gueltig_ab: HEUTE, start_time: "10:00", end_time: "11:30",
  });

  fireEvent.click(screen.getByRole("button", { name: "Termin" }));
  setze("Titel", "Nachklausur");
  setze("Art", "EXAM"); // eine Prüfung wiederholt sich nicht
  setze("Datum", "2027-01-20");
  fireEvent.click(screen.getByText("Speichern"));
  await waitFor(() => expect(api.body("POST")).toMatchObject({ title: "Nachklausur", is_recurring: false, day_of_week: null, event_date: "2027-01-20", semester: null }));
});

it("löscht Termine und meldet Ladefehler", async () => {
  const api = mockApi({ ...routen, "DELETE /api/mission/events/e-1": {} });
  const { unmount } = renderApp(<ScheduleBoard heute={HEUTE} />);
  fireEvent.click((await screen.findAllByText("Optik"))[0]);
  fireEvent.click(await screen.findByText("Löschen"));
  await waitFor(() => expect(api.called("DELETE")).toBe(true));
  unmount();
  mockApi({});
  renderApp(<ScheduleBoard heute={HEUTE} />);
  expect(await screen.findByText("Der Kalender konnte nicht geladen werden.")).toBeInTheDocument();
});
