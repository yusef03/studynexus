import { fireEvent, screen, waitFor } from "@testing-library/react";
import { hochschulen, mockApi } from "@/test/fixtures";
import { router } from "@/test/navigation";
import { renderApp } from "@/test/render";
import { LoginForm } from "../LoginForm";
import { LogoutButton } from "../LogoutButton";
import { RegisterForm } from "../RegisterForm";
import { ResetPasswordForm } from "../ResetPasswordForm";

jest.mock("next/navigation", () => jest.requireActual("@/test/navigation"));
beforeEach(() => jest.clearAllMocks());

const fuelle = (felder: Record<string, string>) =>
  Object.entries(felder).forEach(([name, value]) => fireEvent.change(screen.getByLabelText(name), { target: { value } }));
const klick = (name: string) => fireEvent.click(screen.getByRole("button", { name }));
const bereit = () => screen.findByPlaceholderText("vorname.nachname@stud.example.org");
const PASSWORT = "ein langes passwort";

describe("Anmelden", () => {
  it("ergänzt die Hochschul-Endung und öffnet die gewünschte Seite", async () => {
    const api = mockApi({ ...hochschulen, "POST /api/auth/login": { ok: true } });
    renderApp(<LoginForm locale="de" redirectTo="/de/dashboard/schedule" />);
    await bereit();
    fuelle({ "Hochschul-E-Mail": "Anna.Test", Passwort: PASSWORT });
    klick("Anmelden");
    await waitFor(() => expect(router.push).toHaveBeenCalledWith("/de/dashboard/schedule"));
    expect(api.body("POST")).toEqual({ email: "anna.test@stud.example.org", password: PASSWORT });
  });

  it("folgt keinem fremden Ziel", async () => {
    mockApi({ ...hochschulen, "POST /api/auth/login": { ok: true } });
    renderApp(<LoginForm locale="de" redirectTo="//boese.example" />);
    fuelle({ "Hochschul-E-Mail": "a@stud.example.org", Passwort: PASSWORT });
    klick("Anmelden");
    await waitFor(() => expect(router.push).toHaveBeenCalledWith("/de/dashboard"));
  });

  it("zeigt Fehler vom Server und bei fehlender Verbindung", async () => {
    mockApi({ ...hochschulen, "POST /api/auth/login": new Error("E-Mail oder Passwort falsch") });
    renderApp(<LoginForm locale="de" />);
    fuelle({ "Hochschul-E-Mail": "a@stud.example.org", Passwort: "falsch" });
    klick("Anmelden");
    expect(await screen.findByRole("alert")).toHaveTextContent("E-Mail oder Passwort falsch");
    global.fetch = jest.fn().mockRejectedValue(new Error("weg"));
    klick("Anmelden");
    await waitFor(() => expect(screen.getByRole("alert")).toHaveTextContent("nicht erreichbar"));
    expect(router.push).not.toHaveBeenCalled();
  });

  it("holt die Bestätigung nach, wenn sie noch fehlt", async () => {
    const api = mockApi({ ...hochschulen, "POST /api/auth/login": new Error("NICHT_BESTAETIGT"), "POST /api/auth/code": {}, "POST /api/auth/verify": { ok: true } });
    renderApp(<LoginForm locale="de" />);
    fuelle({ "Hochschul-E-Mail": "a@stud.example.org", Passwort: PASSWORT });
    klick("Anmelden");
    expect(await screen.findByText(/noch nicht bestätigt/)).toBeInTheDocument();
    klick("Code schicken");
    fireEvent.change(await screen.findByLabelText("Code aus der E-Mail"), { target: { value: "12a34 56" } });
    klick("Bestätigen");
    await waitFor(() => expect(router.push).toHaveBeenCalledWith("/de/dashboard/setup"));
    expect(api.body("POST")).toEqual({ email: "a@stud.example.org", password: PASSWORT, code: "123456" });
  });

  it("zeigt und verbirgt das Passwort", () => {
    mockApi(hochschulen);
    renderApp(<LoginForm locale="de" />);
    klick("Passwort anzeigen");
    expect(screen.getByLabelText("Passwort")).toHaveAttribute("type", "text");
    klick("Passwort verbergen");
    expect(screen.getByLabelText("Passwort")).toHaveAttribute("type", "password");
  });
});

describe("Registrieren", () => {
  const ausfuellen = (email: string, wiederholt = PASSWORT) =>
    fuelle({ Name: "Anna Test", "Hochschul-E-Mail": email, "Neues Passwort": PASSWORT, "Passwort wiederholen": wiederholt });

  it("nimmt nur die Endungen der Hochschule", async () => {
    const api = mockApi(hochschulen);
    renderApp(<RegisterForm locale="de" />);
    expect(await screen.findByText("Nur mit @stud.example.org")).toBeInTheDocument();
    ausfuellen("anna@gmail.com");
    klick("Konto erstellen");
    expect(await screen.findByRole("alert")).toHaveTextContent("Hochschul-Adresse (@stud.example.org)");
    ausfuellen("anna@stud.example.org", "etwas anderes");
    klick("Konto erstellen");
    expect(screen.getByRole("alert")).toHaveTextContent("stimmen nicht überein");
    expect(api.called("POST")).toBe(false);
  });

  it("führt nach der Registrierung über den Code direkt zur Einrichtung", async () => {
    const api = mockApi({ ...hochschulen, "POST /api/auth/register": {}, "POST /api/auth/code": {}, "POST /api/auth/verify": { ok: true } });
    renderApp(<RegisterForm locale="de" />);
    await bereit();
    ausfuellen("anna");
    klick("Konto erstellen");
    expect(await screen.findByText("anna@stud.example.org")).toBeInTheDocument();
    expect(api.body("POST")).toEqual({ email: "anna@stud.example.org", password: PASSWORT, full_name: "Anna Test", preferred_language: "de" });
    klick("Code noch einmal schicken");
    expect(await screen.findByText("Neuer Code ist unterwegs.")).toBeInTheDocument();
    fuelle({ "Code aus der E-Mail": "654321" });
    klick("Bestätigen");
    await waitFor(() => expect(router.push).toHaveBeenCalledWith("/de/dashboard/setup"));
  });
});

it("setzt ein vergessenes Passwort mit Code neu", async () => {
  const api = mockApi({ ...hochschulen, "POST /api/auth/passwort-vergessen": {}, "POST /api/auth/passwort-neu": {} });
  renderApp(<ResetPasswordForm locale="de" />);
  await bereit();
  fuelle({ "Hochschul-E-Mail": "anna" });
  klick("Code anfordern");
  expect(await screen.findByText(/Falls es ein Konto für anna@stud.example.org gibt/)).toBeInTheDocument();
  fuelle({ "Code aus der E-Mail": "111222", "Neues Passwort": PASSWORT, "Passwort wiederholen": "anders" });
  klick("Passwort speichern");
  expect(await screen.findByRole("alert")).toHaveTextContent("stimmen nicht überein");
  fuelle({ "Passwort wiederholen": PASSWORT });
  klick("Passwort speichern");
  expect(await screen.findByText("Dein neues Passwort ist gespeichert.")).toBeInTheDocument();
  expect(api.body("POST")).toEqual({ email: "anna@stud.example.org", code: "111222", new_password: PASSWORT });
});

it("meldet ab, auch wenn der Server nicht antwortet", async () => {
  global.fetch = jest.fn().mockRejectedValue(new Error("weg"));
  renderApp(<LogoutButton locale="de" />);
  klick("Abmelden");
  await waitFor(() => expect(router.push).toHaveBeenCalledWith("/de/login"));
});
