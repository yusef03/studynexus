"use client";

import { useRef, useState } from "react";
import { CheckCircle2, FileUp, Loader2 } from "lucide-react";
import { useTranslations } from "next-intl";
import { Button } from "@/components/ui/button";
import { Hinweis } from "@/components/ui/feedback";
import { useImport } from "@/hooks/queries/study";
import { cn } from "@/lib/utils";
import type { ImportErgebnis } from "@/types/import";
import { ImportPreview } from "./ImportPreview";

const DOKUMENTE: ImportErgebnis["art"][] = ["NOTENSPIEGEL", "PRUEFUNGEN", "BEITRAEGE"];

/** PDF auswählen, Vorschau ansehen, übernehmen. Welches Dokument es ist, erkennt das Backend. */
export function DocumentImport({ onImported }: { onImported?: () => void }) {
  const t = useTranslations("dashboard.import");
  const eingabe = useRef<HTMLInputElement>(null);
  const [datei, setDatei] = useState<File | null>(null);
  const [vorschau, setVorschau] = useState<ImportErgebnis | null>(null);
  const [erledigt, setErledigt] = useState<ImportErgebnis["art"][]>([]);
  const [darueber, setDarueber] = useState(false);
  const importiere = useImport();

  const waehle = (neu: File | undefined) => {
    if (!neu) return;
    setDatei(neu);
    setVorschau(null);
    importiere.mutate({ datei: neu, anwenden: false }, { onSuccess: setVorschau });
  };

  const uebernehmen = () =>
    importiere.mutate(
      { datei: datei!, anwenden: true },
      {
        onSuccess: ({ art }) => {
          setErledigt((bisher) => [...bisher, art]);
          abbrechen();
          onImported?.();
        },
      },
    );

  const abbrechen = () => {
    setDatei(null);
    setVorschau(null);
    if (eingabe.current) eingabe.current.value = "";
  };

  return (
    <div className="space-y-4">
      <ul className="space-y-2">
        {DOKUMENTE.map((art) => {
          const fertig = erledigt.includes(art);
          return (
            <li key={art} className="flex items-start gap-2 text-sm">
              <CheckCircle2 className={cn("mt-0.5 h-4 w-4 shrink-0", fertig ? "text-green-600" : "text-muted-foreground/40")} aria-hidden="true" />
              <span>
                <span className="font-medium">{t(`kinds.${art}`)}</span>{" "}
                <span className="text-muted-foreground">{fertig ? t("done") : t(`why.${art}`)}</span>
              </span>
            </li>
          );
        })}
      </ul>

      {vorschau ? (
        <>
          <ImportPreview ergebnis={vorschau} />
          <div className="flex justify-end gap-2">
            <Button variant="outline" onClick={abbrechen} disabled={importiere.isPending}>{t("cancel")}</Button>
            <Button onClick={uebernehmen} disabled={importiere.isPending}>{importiere.isPending ? t("applying") : t("apply")}</Button>
          </div>
        </>
      ) : (
        <label
          onDragOver={(e) => { e.preventDefault(); setDarueber(true); }}
          onDragLeave={() => setDarueber(false)}
          onDrop={(e) => { e.preventDefault(); setDarueber(false); waehle(e.dataTransfer.files[0]); }}
          className={cn(
            "flex cursor-pointer flex-col items-center gap-2 rounded-xl border-2 border-dashed px-4 py-8 text-center transition-colors",
            "focus-within:border-primary hover:border-primary/60",
            darueber && "border-primary bg-primary/5",
          )}
        >
          {importiere.isPending
            ? <Loader2 className="h-6 w-6 animate-spin text-primary" aria-hidden="true" />
            : <FileUp className="h-6 w-6 text-primary" aria-hidden="true" />}
          <span className="text-sm font-medium">{importiere.isPending ? t("reading") : t("drop")}</span>
          <span className="text-xs text-muted-foreground">{t("privacy")}</span>
          <input
            ref={eingabe}
            type="file"
            accept="application/pdf"
            className="sr-only"
            aria-label={t("drop")}
            disabled={importiere.isPending}
            onChange={(e) => waehle(e.target.files?.[0])}
          />
        </label>
      )}
      {importiere.isError && <Hinweis art="fehler">{importiere.error.message || t("failed")}</Hinweis>}
    </div>
  );
}
