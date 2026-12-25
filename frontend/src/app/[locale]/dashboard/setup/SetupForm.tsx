"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { useTranslations } from "next-intl";
import { DocumentImport } from "@/components/import/DocumentImport";
import { Button } from "@/components/ui/button";
import { useUniversities } from "@/hooks/queries/hochschulen";
import { useUserProgram } from "@/hooks/queries/study";
import { istHochschulEmail } from "@/lib/email";
import { ProgramForm } from "./ProgramForm";

interface Props {
  locale: string;
  email: string;
  /** false = es gibt schon einen Studiengang, der gewechselt werden soll */
  neu: boolean;
}

/** Einmalige Einrichtung: aus den Dokumenten der Hochschule oder von Hand. */
export function SetupForm({ locale, email, neu }: Props) {
  const t = useTranslations("dashboard.setup");
  const router = useRouter();
  const { data: unis = [] } = useUniversities();
  const { data: program } = useUserProgram();
  const [vonHand, setVonHand] = useState(!neu);

  const kannEinlesen = neu && unis.some((u) => u.importformat && istHochschulEmail(email, u.email_domains));
  const fertig = () => {
    router.push(`/${locale}/dashboard`);
    router.refresh();
  };

  return (
    <main className="mx-auto min-h-screen max-w-xl px-4 py-12">
      <h1 className="text-2xl font-bold">{t("title")}</h1>
      <p className="mt-1 text-sm text-muted-foreground">{t(kannEinlesen && !vonHand ? "subtitleImport" : "subtitle")}</p>
      <div className="mt-6 rounded-xl border bg-card shadow-sm p-5 sm:p-6">
        {kannEinlesen && !vonHand ? (
          <div className="space-y-5">
            <DocumentImport />
            {program && <Button className="w-full" onClick={fertig}>{t("finish")}</Button>}
          </div>
        ) : (
          <ProgramForm neu={neu} onSaved={fertig} />
        )}
      </div>
      {kannEinlesen && !program && (
        <button type="button" onClick={() => setVonHand(!vonHand)} className="mt-4 text-sm text-primary hover:underline">
          {t(vonHand ? "useImport" : "useManual")}
        </button>
      )}
    </main>
  );
}
