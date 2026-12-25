import { NextRequest, NextResponse } from "next/server";
import { BACKEND } from "@/lib/backend";
import { COOKIE } from "@/lib/session";

/**
 * Der einzige Weg vom Browser zum Backend.
 *
 * Der Zugangsschlüssel verlässt den Server nie als Text: Liefert das Backend einen neuen,
 * landet er in einem Cookie, das JavaScript nicht lesen kann. Die Rechte prüft das Backend.
 */
const BEREICHE = new Set([
  "admin", "auth", "exam-regulations", "faculties", "me", "mission", "programs", "universities",
]);
const BEENDET_SITZUNG = new Set(["auth/logout", "me/loeschen"]);
const MAX_BYTES = 6 * 1024 * 1024;
const ZURUECK = ["content-type", "content-disposition", "retry-after"];

type Kontext = { params: Promise<{ pfad: string[] }> };

function fehler(status: number, detail: string) {
  return NextResponse.json({ detail }, { status, headers: { "Cache-Control": "no-store" } });
}

/** Liest höchstens MAX_BYTES, egal welche Größe der Browser angibt. null = zu groß. */
async function lies(request: NextRequest): Promise<Uint8Array<ArrayBuffer> | null | undefined> {
  if (!request.body || ["GET", "HEAD"].includes(request.method)) return undefined;
  const stuecke: Uint8Array[] = [];
  let laenge = 0;
  const leser = request.body.getReader();
  for (let teil = await leser.read(); !teil.done; teil = await leser.read()) {
    laenge += teil.value.length;
    if (laenge > MAX_BYTES) {
      await leser.cancel();
      return null;
    }
    stuecke.push(teil.value);
  }
  const alles = new Uint8Array(laenge);
  let stelle = 0;
  for (const s of stuecke) {
    alles.set(s, stelle);
    stelle += s.length;
  }
  return alles;
}

function kopfzeilen(request: NextRequest): Headers {
  const h = new Headers();
  for (const name of ["content-type", "x-admin-token"]) {
    const wert = request.headers.get(name);
    if (wert) h.set(name, wert);
  }
  const token = request.cookies.get(COOKIE)?.value;
  if (token) h.set("authorization", `Bearer ${token}`);
  // Die Adresse kann der Browser frei erfinden. Verlässlich ist nur der letzte Eintrag, und auch der
  // nur, wenn ein eigener Reverse Proxy davor steht und ihn anhängt.
  const ip = process.env.TRUST_PROXY === "true" && request.headers.get("x-forwarded-for")?.split(",").pop()?.trim();
  if (ip) h.set("x-forwarded-for", ip);
  return h;
}

async function weiterleiten(request: NextRequest, { params }: Kontext) {
  const { pfad } = await params;
  if (!BEREICHE.has(pfad[0]) || pfad.some((teil) => teil === "" || teil === "." || teil === "..")) {
    return fehler(404, "Not found");
  }
  const ziel = pfad.map(encodeURIComponent).join("/");
  const inhalt = await lies(request);
  if (inhalt === null) return fehler(413, "Die Datei ist zu groß.");

  let upstream: Response | null = null;
  try {
    upstream = await fetch(`${BACKEND}/${ziel}${request.nextUrl.search}`, {
      method: request.method,
      headers: kopfzeilen(request),
      body: inhalt,
      cache: "no-store",
      redirect: "manual",
    });
  } catch {
    // Abmelden muss auch ohne Backend klappen
    if (ziel !== "auth/logout") return fehler(502, "Der Server ist gerade nicht erreichbar.");
  }

  let antwort: NextResponse;
  let neuerToken: { access_token: string; expires_in: number } | null = null;
  const status = upstream?.status ?? 204;
  if (!upstream || status === 204) {
    antwort = new NextResponse(null, { status: 204 });
  } else if (upstream.headers.get("content-type")?.startsWith("application/json")) {
    const daten = await upstream.json();
    if (daten?.access_token) neuerToken = daten;
    antwort = NextResponse.json(neuerToken ? { ok: true } : daten, { status });
  } else {
    antwort = new NextResponse(await upstream.arrayBuffer(), { status });
  }
  for (const name of ZURUECK) {
    const wert = upstream?.headers.get(name);
    if (wert && !neuerToken) antwort.headers.set(name, wert);
  }
  antwort.headers.set("Cache-Control", "no-store");

  // Ohne HTTPS (lokal) würde der Browser ein "secure"-Cookie verwerfen
  const secure = !process.env.APP_URL?.startsWith("http://localhost");
  const cookie = { httpOnly: true, secure, sameSite: "lax", path: "/" } as const;
  if (neuerToken) {
    antwort.cookies.set(COOKIE, neuerToken.access_token, { ...cookie, maxAge: neuerToken.expires_in });
  } else if (ziel === "auth/logout" || (BEENDET_SITZUNG.has(ziel) && status < 300)) {
    antwort.cookies.set(COOKIE, "", { ...cookie, maxAge: 0 });
  }
  return antwort;
}

export { weiterleiten as GET, weiterleiten as POST, weiterleiten as PUT, weiterleiten as PATCH, weiterleiten as DELETE };
