import type { UniversityResponse } from "@/types/study";

export const alleEndungen = (unis: UniversityResponse[] = []) => unis.flatMap((u) => u.email_domains);

/** Ergänzt die Endung, wenn nur der Teil vor dem @ eingetippt wurde und es genau eine gibt. */
export function vollstaendigeEmail(eingabe: string, endungen: string[]): string {
  const email = eingabe.trim().toLowerCase();
  return !email.includes("@") && endungen.length === 1 ? `${email}@${endungen[0]}` : email;
}

export function istHochschulEmail(email: string, endungen: string[]): boolean {
  return endungen.some((endung) => email.endsWith(`@${endung.toLowerCase()}`));
}
