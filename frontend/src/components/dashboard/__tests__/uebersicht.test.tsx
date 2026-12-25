import { fireEvent, screen, waitFor } from "@testing-library/react";
import { makeModule, mockApi, program, termin } from "@/test/fixtures";
import { usePathname } from "@/test/navigation";
import { renderApp } from "@/test/render";
import { AppSidebar } from "../AppSidebar";
import { ExamCountdownWidget } from "../ExamCountdownWidget";
import { MobileNav } from "../MobileNav";
import { OpenTasks } from "../OpenTasks";
import { UpcomingWidget } from "../UpcomingWidget";

jest.mock("next/navigation", () => jest.requireActual("@/test/navigation"));
const HEUTE = "2026-12-23";

it("zählt die Tage bis zu den angemeldeten Prüfungen", async () => {
  const pruefung = (id: string, name: string, tag: string | null, rest = {}) =>
    makeModule({ id, module_id: id, status: "REGISTERED", pruefungs_datum: tag, module: { name }, ...rest });
  mockApi({
    "GET /api/me/program": program,
    "GET /api/me/modules": [{ semester: "2026W", fachsemester: 5, modules: [
      pruefung("b", "Optik", "2027-01-14", { versuch_nummer: 2, pruefung_von: "08:00:00" }), pruefung("a", "Mechanik", "2026-12-24"),
      pruefung("c", "Alt", "2026-06-22"), pruefung("d", "Ohne Termin", null), makeModule({ id: "e", status: "PASSED", pruefungs_datum: "2027-02-01", module: { name: "Fertig" } }),
    ] }],
  });
  renderApp(<ExamCountdownWidget heute={HEUTE} />);
  expect(await screen.findByText("2 angemeldet")).toBeInTheDocument();
  const eintraege = screen.getAllByRole("listitem").map((e) => e.textContent);
  expect(eintraege[0]).toContain("1TagMechanik");
  expect(eintraege[1]).toMatch(/22TageOptik.*08:00 · 2\. Versuch/);
  expect(screen.queryByText("Fertig")).not.toBeInTheDocument();
  // Termin vorbei, Ergebnis fehlt: führt direkt zum Eintragen
  fireEvent.click(screen.getByRole("button", { name: "Alt" }));
  expect(await screen.findByRole("dialog", { name: "Alt" })).toBeInTheDocument();
});

it("zeigt fällige Aufgaben zuerst", async () => {
  const task = (id: string, title: string, due: string | null, priority = "LOW", status = "TODO") =>
    ({ id, title, due_date: due && new Date(`${due}T23:59:00`).toISOString(), priority, status, module_id: null, is_submission: false, description: null });
  mockApi({ "GET /api/mission/tasks": [
    task("1", "Irgendwann", null), task("2", "Wichtig", null, "HIGH"), task("3", "Später", "2027-01-10"), task("4", "Heute", HEUTE), task("5", "Verpasst", "2026-12-20"),
    task("6", "Fertig", "2026-12-01", "HIGH", "DONE"), task("7", "Noch was", null), task("8", "Und noch was", null),
  ], "GET /api/me/modules": [] });
  renderApp(<OpenTasks heute={HEUTE} />);
  await screen.findByText("Verpasst");
  expect(screen.getAllByRole("listitem").map((e) => e.textContent)).toEqual(
    ["Verpasstüberfällig", "Heuteheute", "Später10. Jan.", "Wichtig", "Irgendwann", "Noch was"]);
  expect(screen.getByText("und 1 weitere")).toBeInTheDocument();
  fireEvent.click(screen.getByText("Neu"));
  expect(screen.getByRole("dialog", { name: "Neue Aufgabe" })).toBeInTheDocument();
});

it("zeigt die nächsten 7 Tage", async () => {
  mockApi({ "GET /api/me/kalender?von=2026-12-23&bis=2026-12-29": { heute: HEUTE, aktuelles_semester: "2026W", semester: [], termine: [
    termin({ id: "1", titel: { de: "Weihnachtspause" }, art: "PAUSE", datum: "2026-12-21", bis_datum: "2027-01-05" }), termin({ id: "2", titel: { de: "Treffen" }, datum: "2026-12-28", von: "10:00:00" }),
    termin({ id: "3", titel: { de: "Geheim" }, datum: "2026-12-28", versteckt: true }),
  ] } });
  renderApp(<UpcomingWidget heute={HEUTE} />);
  expect(await screen.findByText("Weihnachtspause")).toBeInTheDocument();
  expect(screen.getByText("bis 5. Januar")).toBeInTheDocument();
  expect(screen.getByText("Montag, 28. Dezember")).toBeInTheDocument();
  expect(screen.queryByText("Geheim")).not.toBeInTheDocument();
});

it("führt durch die App und zeigt die Verwaltung nur Admins", async () => {
  mockApi({ "GET /api/me/program": program });
  usePathname.mockReturnValue("/de/dashboard/fees");
  const { unmount } = renderApp(<AppSidebar locale="de" isAdmin={false} />);
  expect(await screen.findByText("5. Semester")).toBeInTheDocument();
  expect(screen.getByRole("link", { name: "Semesterbeiträge" })).toHaveAttribute("aria-current", "page");
  expect(screen.getByRole("link", { name: "Übersicht" })).not.toHaveAttribute("aria-current");
  expect(screen.queryByText("Verwaltung")).not.toBeInTheDocument();
  unmount();
  renderApp(<MobileNav locale="de" isAdmin />);
  fireEvent.click(screen.getByLabelText("Menü öffnen"));
  expect(screen.getByRole("link", { name: "Verwaltung" })).toHaveAttribute("href", "/de/admin");
  fireEvent.click(screen.getByRole("link", { name: "Kalender" }));
  await waitFor(() => expect(screen.queryByRole("link", { name: "Kalender" })).not.toBeInTheDocument());
});
