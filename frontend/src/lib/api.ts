/** Alle Anfragen aus dem Browser laufen hier durch. */

interface Pruefhinweis {
  msg: string;
}

export class ApiError extends Error {
  constructor(public status: number, detail: unknown) {
    super(lesbar(detail));
  }
}

/** Backend-Fehler als Text. Leer, wenn es keine lesbare Begründung gibt. */
function lesbar(detail: unknown): string {
  if (typeof detail === "string") return detail;
  if (Array.isArray(detail)) {
    return (detail as Pruefhinweis[]).map((d) => d.msg.replace(/^Value error, /, "")).join(" ");
  }
  return "";
}

interface Optionen {
  method?: "GET" | "POST" | "PUT" | "PATCH" | "DELETE";
  json?: unknown;
  datei?: Blob;
}

export async function api<T = void>(pfad: string, { method = "GET", json, datei }: Optionen = {}): Promise<T> {
  const headers: Record<string, string> = method === "GET" ? {} : { "x-studynexus-client": "true" };
  if (json !== undefined) headers["Content-Type"] = "application/json";
  if (datei) headers["Content-Type"] = "application/octet-stream";

  const res = await fetch(`/api/${pfad}`, { method, headers, body: datei ?? (json === undefined ? undefined : JSON.stringify(json)) });
  if (res.status === 204) return undefined as T;
  const daten = await res.json().catch(() => null);
  if (!res.ok) throw new ApiError(res.status, daten?.detail);
  return daten as T;
}
