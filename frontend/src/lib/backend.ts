import "server-only";
import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { COOKIE } from "@/lib/session";

export const BACKEND = process.env.BACKEND_API_URL ?? "http://localhost:8000/api/v1";

export async function sitzungstoken(locale: string): Promise<string> {
  const token = (await cookies()).get(COOKIE)?.value;
  return token ?? redirect(`/${locale}/login`);
}

/** Abfrage beim Rendern einer Seite. status 0 = Backend nicht erreichbar. */
export async function backendGet<T>(pfad: string, token: string): Promise<{ status: number; daten: T | null }> {
  try {
    const res = await fetch(`${BACKEND}/${pfad}`, { headers: { Authorization: `Bearer ${token}` }, cache: "no-store" });
    return { status: res.status, daten: res.ok ? ((await res.json()) as T) : null };
  } catch {
    return { status: 0, daten: null };
  }
}
