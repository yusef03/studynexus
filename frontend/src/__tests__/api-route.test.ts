/** @jest-environment node */
import { NextRequest } from "next/server";
import { GET, POST } from "@/app/api/[...pfad]/route";

const backend = jest.fn();
global.fetch = backend as unknown as typeof fetch;
beforeEach(() => backend.mockReset());

function ruf(pfad: string, init: { method?: string; body?: BodyInit; headers?: Record<string, string> } = {}) {
  const handler = init.method === "POST" ? POST : GET;
  const url = new URL(`https://app.example/api/${pfad}`);
  return handler(new NextRequest(url, init), { params: Promise.resolve({ pfad: pfad.split("?")[0].split("/") }) });
}
const json = (daten: unknown, status = 200) => Response.json(daten, { status });

it("gibt neue Zugangsschlüssel nur als Cookie weiter, nie als Text", async () => {
  backend.mockResolvedValue(json({ access_token: "geheim", expires_in: 3600 }));
  const antwort = await ruf("auth/login", { method: "POST", body: "{}" });
  expect(await antwort.text()).toBe('{"ok":true}');
  const cookie = antwort.headers.get("set-cookie")!;
  for (const teil of ["access_token=geheim", "HttpOnly", "Secure", "SameSite=lax", "Max-Age=3600"]) expect(cookie).toMatch(new RegExp(teil, "i"));
});

it.each([["true", { "x-forwarded-for": "9.9.9.9" }], [undefined, {}]])("glaubt der Adresse nur hinter einem eigenen Proxy (%s)", async (trust, adresse) => {
  process.env.TRUST_PROXY = trust ?? "";
  backend.mockResolvedValue(json([]));
  await ruf("me/modules?x=1", { headers: { cookie: "access_token=abc", "x-forwarded-for": "1.1.1.1, 9.9.9.9", "x-boese": "1", authorization: "Bearer fremd" } });
  const [url, { headers }] = backend.mock.calls[0];
  expect(url).toMatch(/\/api\/v1\/me\/modules\?x=1$/);
  expect(Object.fromEntries(headers)).toEqual({ authorization: "Bearer abc", ...adresse });
});

it.each(["docs", "openapi.json", "health", "me/../admin/users", "me//x"])("sperrt %s", async (pfad) => {
  const antwort = await GET(new NextRequest("https://app.example/api/x"), { params: Promise.resolve({ pfad: pfad.split("/") }) });
  expect(antwort.status).toBe(404);
  expect(backend).not.toHaveBeenCalled();
});

it("verpackt Sonderzeichen im Pfad", async () => {
  backend.mockResolvedValue(json({}));
  await GET(new NextRequest("https://app.example/api/x"), { params: Promise.resolve({ pfad: ["me", "a/../../b?c"] }) });
  expect(backend.mock.calls[0][0]).toMatch(/\/me\/a%2F\.\.%2F\.\.%2Fb%3Fc$/);
});

it("bricht zu große Dateien ab", async () => {
  const antwort = await ruf("me/import", { method: "POST", body: new Uint8Array(6 * 1024 * 1024 + 1) });
  expect(antwort.status).toBe(413);
  expect(backend).not.toHaveBeenCalled();
});

it("reicht Dateien und Fehler durch", async () => {
  backend.mockResolvedValue(new Response("BEGIN:VCALENDAR", { headers: { "content-type": "text/calendar", "content-disposition": "attachment", "x-intern": "1" } }));
  const ics = await ruf("me/kalender/export.ics");
  expect(await ics.text()).toBe("BEGIN:VCALENDAR");
  expect(ics.headers.get("content-disposition")).toBe("attachment");
  expect(ics.headers.get("x-intern")).toBeNull();
  expect(ics.headers.get("cache-control")).toBe("no-store");

  backend.mockResolvedValue(json({ detail: "Zu viele Versuche" }, 429));
  expect((await ruf("auth/login", { method: "POST", body: "{}" })).status).toBe(429);
});

it("meldet ab, auch wenn das Backend nicht erreichbar ist", async () => {
  backend.mockRejectedValue(new Error("weg"));
  const abmelden = await ruf("auth/logout", { method: "POST" });
  expect(abmelden.status).toBe(204);
  expect(abmelden.headers.get("set-cookie")).toMatch(/access_token=;.*Max-Age=0/i);
  expect((await ruf("me")).status).toBe(502);
});

it("behält die Sitzung, wenn das Löschen des Kontos scheitert", async () => {
  backend.mockResolvedValueOnce(json({ detail: "Falsches Passwort" }, 400));
  expect((await ruf("me/loeschen", { method: "POST", body: "{}" })).headers.get("set-cookie")).toBeNull();
  backend.mockResolvedValueOnce(new Response(null, { status: 204 }));
  expect((await ruf("me/loeschen", { method: "POST", body: "{}" })).headers.get("set-cookie")).toMatch(/Max-Age=0/i);
});
