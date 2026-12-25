import { fireEvent, screen, waitFor, within } from "@testing-library/react";
import { hochschulen, mockApi, program } from "@/test/fixtures";
import { router, usePathname } from "@/test/navigation";
import { renderApp } from "@/test/render";
import { AppearanceSettings } from "../AppearanceSettings";
import { DeleteAccount } from "../DeleteAccount";
import { PasswordSettings } from "../PasswordSettings";
import { ProfileSettings } from "../ProfileSettings";

jest.mock("next/navigation", () => jest.requireActual("@/test/navigation"));
beforeEach(() => jest.clearAllMocks());

const setze = (label: string, value: string) => fireEvent.change(screen.getByLabelText(label), { target: { value } });

it("zeigt Profil und Studiengang", async () => {
  mockApi({ ...hochschulen, "GET /api/me/program": program });
  renderApp(<ProfileSettings user={{ id: "1", email: "a@stud.example.org", full_name: null, university: null, preferred_language: "de", is_admin: false, created_at: "" }} />);
  expect(await screen.findByText("Physik (B.Sc.), 2030")).toBeInTheDocument();
  expect(screen.getByText("WiSe 2024/25, jetzt im 5. Semester")).toBeInTheDocument();
  expect(screen.getByRole("link", { name: "Studiengang ändern" })).toHaveAttribute("href", "/de/dashboard/setup?wechseln=1");
  fireEvent.click(await screen.findByText("PDF einlesen"));
  expect(screen.getByRole("dialog")).toHaveTextContent("nur gelesen und nicht gespeichert");
});

it("stellt Farben sofort um und merkt sie sich", () => {
  renderApp(<AppearanceSettings theme="system" />);
  setze("Farben", "dark");
  expect(document.documentElement).toHaveClass("dark");
  expect(document.cookie).toContain("theme=dark");
  setze("Farben", "system");
  expect(document.documentElement).not.toHaveClass("dark");
});

it("wechselt die Sprache auf derselben Seite", () => {
  usePathname.mockReturnValue("/de/dashboard/settings");
  renderApp(<AppearanceSettings theme="light" />);
  setze("Sprache", "en");
  expect(router.push).toHaveBeenCalledWith("/en/dashboard/settings");
});

it("ändert das Passwort nur mit passender Wiederholung", async () => {
  const api = mockApi({ "PUT /api/me/password": { ok: true } });
  renderApp(<PasswordSettings email="a@stud.example.org" />);
  setze("Aktuelles Passwort", "altes passwort");
  setze("Neues Passwort", "neues passwort");
  setze("Passwort wiederholen", "anders");
  fireEvent.click(screen.getByRole("button", { name: "Passwort ändern" }));
  expect(await screen.findByRole("alert")).toHaveTextContent("stimmen nicht überein");
  setze("Passwort wiederholen", "neues passwort");
  fireEvent.click(screen.getByRole("button", { name: "Passwort ändern" }));
  expect(await screen.findByText("Passwort geändert.")).toBeInTheDocument();
  expect(api.body("PUT")).toEqual({ old_password: "altes passwort", new_password: "neues passwort" });
  expect(screen.getByLabelText("Aktuelles Passwort")).toHaveValue("");
});

it("löscht das Konto erst nach Passwort", async () => {
  const routen: Record<string, unknown> = { "POST /api/me/loeschen": new Error("Falsches Passwort") };
  const api = mockApi(routen);
  renderApp(<DeleteAccount locale="de" />);
  fireEvent.click(screen.getByRole("button", { name: "Konto löschen" }));
  const dialog = within(screen.getByRole("dialog"));
  setze("Zur Sicherheit dein Passwort", "geheim");
  fireEvent.click(dialog.getByText("Endgültig löschen"));
  expect(await screen.findByRole("alert")).toHaveTextContent("Falsches Passwort");
  expect(router.push).not.toHaveBeenCalled();
  routen["POST /api/me/loeschen"] = {};
  fireEvent.click(dialog.getByText("Endgültig löschen"));
  await waitFor(() => expect(router.push).toHaveBeenCalledWith("/de"));
  expect(api.body("POST")).toEqual({ password: "geheim" });
});
