import "server-only";
import { getTimeZone } from "next-intl/server";
import { kalendertag } from "@/lib/datum";

/** Heutiger Tag an der Hochschule, unabhängig von der Uhr des Servers. */
export async function heute(): Promise<string> {
  return kalendertag(new Date(), await getTimeZone());
}
