/** @jest-environment node */
import { NextRequest } from "next/server";
import { proxy } from "@/proxy";

const HOST = "studynexus.example";
const token = (admin: boolean) => `x.${btoa(JSON.stringify({ is_admin: admin }))}.y`;

function anfrage(pfad: string, { method = "GET", cookie, ...headers }: Record<string, string> = {}) {
  const h = new Headers({ host: HOST, ...headers });
  if (cookie) h.set("cookie", `access_token=${cookie}`);
  return proxy(new NextRequest(`https://${HOST}${pfad}`, { method, headers: h }));
}
const ziel = (antwort: Response) => antwort.headers.get("location")?.replace(`https://${HOST}`, "");
const eigen = { "x-studynexus-client": "true", origin: `https://${HOST}` };

describe("Schutz vor fremden Anfragen", () => {
  it.each(["POST", "PUT", "PATCH", "DELETE"])("lässt %s nur von der eigenen Seite zu", (method) => {
    expect(anfrage("/api/me/modules", { method, ...eigen }).status).toBe(200);
    expect(anfrage("/api/me/modules", { method }).status).toBe(403);
    expect(anfrage("/api/me/modules", { method, ...eigen, origin: "https://boese.example" }).status).toBe(403);
    expect(anfrage("/api/me/modules", { method, ...eigen, origin: `https://${HOST}.boese.example` }).status).toBe(403);
    expect(anfrage("/api/me/modules", { method, ...eigen, origin: "null" }).status).toBe(403);
  });

  it("prüft auch Pfade mit Punkt", () => {
    expect(anfrage("/api/me/kalender/export.ics", { method: "POST" }).status).toBe(403);
    expect(anfrage("/api/me/kalender/export.ics").status).toBe(200);
  });

  it("nimmt den Referer, wenn der Browser keinen Origin schickt", () => {
    expect(anfrage("/api/me", { method: "PUT", "x-studynexus-client": "true", referer: "https://boese.example/x" }).status).toBe(403);
    expect(anfrage("/api/me", { method: "PUT", "x-studynexus-client": "true", referer: `https://${HOST}/de` }).status).toBe(200);
  });
});

describe("Seiten", () => {
  it("schickt ohne Anmeldung zum Login und merkt sich die Seite", () => {
    expect(ziel(anfrage("/en/dashboard/schedule"))).toBe("/en/login?from=%2Fen%2Fdashboard%2Fschedule");
    expect(ziel(anfrage("/de/admin"))).toBe("/de/login?from=%2Fde%2Fadmin");
  });

  it.each(["/de", "/de/login", "/de/register", "/en/passwort-vergessen"])("zeigt %s ohne Anmeldung", (pfad) => {
    expect(ziel(anfrage(pfad))).toBeUndefined();
  });

  it("öffnet die Verwaltung nur für Admins", () => {
    expect(ziel(anfrage("/de/admin/users", { cookie: token(false) }))).toBe("/de/dashboard");
    expect(ziel(anfrage("/de/admin/users", { cookie: token(true) }))).toBeUndefined();
  });

  it("schickt bei jeder Antwort neue Inhaltsregeln mit", () => {
    const regeln = [anfrage("/de/login"), anfrage("/de/login")].map((a) => a.headers.get("content-security-policy")!);
    expect(regeln[0]).toMatch(/script-src 'self' 'nonce-[\w+/=]+' 'strict-dynamic'(;|$)/);
    expect(regeln[0]).toContain("frame-ancestors 'none'");
    expect(regeln[0]).not.toEqual(regeln[1]);
  });
});
