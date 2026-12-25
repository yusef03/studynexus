"use client";

import { useState } from "react";
import { useTranslations } from "next-intl";
import { ApiError } from "@/lib/api";

/** Ein Formular absenden: Ladezustand und lesbare Fehlermeldung an einer Stelle. */
export function useAbsenden(ersatztext: string) {
  const t = useTranslations("common");
  const [fehler, setFehler] = useState<string | null>(null);
  const [laeuft, setLaeuft] = useState(false);

  async function absenden(aktion: () => Promise<void>) {
    setFehler(null);
    setLaeuft(true);
    try {
      await aktion();
    } catch (e) {
      setFehler(e instanceof ApiError ? e.message || ersatztext : t("networkError"));
    } finally {
      setLaeuft(false);
    }
  }

  return { absenden, laeuft, fehler, setFehler };
}
