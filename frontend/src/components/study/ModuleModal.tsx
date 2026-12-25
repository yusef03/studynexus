"use client";

import { useState } from "react";
import { useLocale, useTranslations } from "next-intl";
import { Button } from "@/components/ui/button";
import { Dialog } from "@/components/ui/dialog";
import { Hinweis } from "@/components/ui/feedback";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select } from "@/components/ui/select";
import { useRemoveModule, useUpdateModule, type ModulAenderung } from "@/hooks/queries/study";
import { uhrzeit } from "@/lib/datum";
import { modulName } from "@/lib/module";
import { formatNote, localText, notenFuerStatus } from "@/lib/regelwerk";
import { semesterLabel, semesterPlus } from "@/lib/semesterUtils";
import type { StudentModuleResponse, StudiengangStatus, UserProgramResponse } from "@/types/study";
import { PruefungsartChip } from "./PruefungsartChip";

const STATUS_OPTIONS: StudiengangStatus[] = ["PLANNED", "REGISTERED", "PASSED", "FAILED"];
/** So viele Semester nach der Regelstudienzeit stehen noch zur Auswahl. */
const RESERVE = 10;

interface Props {
  studentModule: StudentModuleResponse;
  /** Kürzel des Sammelmoduls, wenn es ein eigenes Fach ist */
  parentKuerzel?: string | null;
  program: UserProgramResponse;
  onClose: () => void;
}

/** Nur was sich geändert hat, damit nichts überschrieben wird, was hier niemand angefasst hat. */
function unterschied<T extends object>(vorher: T, nachher: T): Partial<T> {
  return Object.fromEntries(Object.entries(nachher).filter(([k, v]) => vorher[k as keyof T] !== v)) as Partial<T>;
}

export function ModuleModal({ studentModule: sm, parentKuerzel = null, program, onClose }: Props) {
  const t = useTranslations("dashboard.modal");
  const tStatus = useTranslations("dashboard.modules.status");
  const tHint = useTranslations("dashboard.studyPlan.hints");
  const locale = useLocale();
  const { regelwerk } = program;

  const vorher = {
    status: sm.status,
    note: sm.note,
    fehlversuche: sm.fehlversuche,
    fehlversuch_semester: sm.fehlversuch_semester,
    kategorie: sm.kategorie,
    zaehlt: sm.zaehlt,
    semester: sm.semester,
    pruefungs_datum: sm.pruefungs_datum,
    pruefung_von: uhrzeit(sm.pruefung_von) || null,
    pruefung_bis: uhrzeit(sm.pruefung_bis) || null,
    pruefung_ort: sm.pruefung_ort,
    pruefer: sm.pruefer,
  };
  const [werte, setWerte] = useState(vorher);
  const setze = (neu: Partial<typeof vorher>) => setWerte((alt) => ({ ...alt, ...neu }));
  const [confirmRemove, setConfirmRemove] = useState(false);

  const updateModule = useUpdateModule();
  const removeModule = useRemoveModule();
  const busy = updateModule.isPending || removeModule.isPending;
  const fehler = updateModule.error ?? removeModule.error;

  const { status, note, fehlversuche } = werte;
  const benotet = sm.module ? sm.module.ist_benotet : (sm.custom_ist_benotet ?? true);
  const noten = notenFuerStatus(regelwerk, status);
  const failed = status === "FAILED";
  const versuchOptionen = Array.from({ length: sm.max_versuche }, (_, i) => (failed ? i + 1 : i));
  const kategorien = regelwerk.sammelmodule.find((s) => s.modul === parentKuerzel)?.kategorien ?? [];
  const waehlbar = status === "PASSED" && (sm.module?.modul_typ === "WAHLPFLICHT" || !!sm.parent_module_id);
  const entfernbar = sm.module?.modul_typ !== "PFLICHT" && sm.status !== "PASSED";
  const mitTermin = status === "REGISTERED" || !!werte.pruefungs_datum;

  const anzahl = Math.max(program.program.regelstudienzeit, program.fachsemester) + RESERVE;
  const semester = Array.from({ length: anzahl }, (_, i) => semesterPlus(program.start_semester, i));

  const handleStatus = (next: StudiengangStatus) => {
    // Nicht bestanden ist ein weiterer Fehlversuch, alles andere lässt die Zahl stehen
    const neu = next === "FAILED" && sm.status !== "FAILED" ? sm.fehlversuche + 1 : sm.fehlversuche;
    setze({
      status: next,
      note: note !== null && notenFuerStatus(regelwerk, next).includes(note) ? note : null,
      fehlversuche: Math.min(neu, next === "FAILED" ? sm.max_versuche : sm.max_versuche - 1),
      // Abgemeldet: Der Termin gilt nicht mehr und der Planer sucht einen neuen Platz
      ...(next === "PLANNED" && sm.status === "REGISTERED" && {
        semester: null, pruefungs_datum: null, pruefung_von: null, pruefung_bis: null, pruefung_ort: null,
      }),
    });
  };

  const handleSave = () => {
    const aenderung: ModulAenderung = unterschied(vorher, werte);
    if (Object.keys(aenderung).length === 0) return onClose();
    updateModule.mutate({ id: sm.id, ...aenderung }, { onSuccess: onClose });
  };

  const handleRemove = () => {
    if (!confirmRemove) return setConfirmRemove(true);
    removeModule.mutate(sm.id, { onSuccess: onClose });
  };

  const textfeld = (feld: "pruefung_ort" | "pruefer", label: string) => (
    <div className="space-y-1.5">
      <Label htmlFor={`modal-${feld}`}>{label}</Label>
      <Input id={`modal-${feld}`} maxLength={200} value={werte[feld] ?? ""} onChange={(e) => setze({ [feld]: e.target.value || null })} />
    </div>
  );
  const zeitfeld = (feld: "pruefung_von" | "pruefung_bis", label: string) => (
    <div className="space-y-1.5">
      <Label htmlFor={`modal-${feld}`}>{label}</Label>
      <Input id={`modal-${feld}`} type="time" value={werte[feld] ?? ""} onChange={(e) => setze({ [feld]: e.target.value || null })} />
    </div>
  );

  return (
    <Dialog
      title={modulName(sm)}
      onClose={onClose}
      footer={
        <>
          {entfernbar && (
            <Button variant="ghost" className="mr-auto text-destructive" onClick={handleRemove} disabled={busy}>
              {confirmRemove ? t("removeConfirm") : t("remove")}
            </Button>
          )}
          <Button variant="outline" onClick={onClose} disabled={busy}>{t("close")}</Button>
          {!sm.ist_abgeleitet && (
            <Button onClick={handleSave} disabled={busy}>{updateModule.isPending ? t("saving") : t("save")}</Button>
          )}
        </>
      }
    >
      <div className="flex flex-wrap items-center gap-1.5 text-xs text-muted-foreground">
        {sm.module?.kuerzel && <span className="font-medium">{sm.module.kuerzel}</span>}
        <span>{sm.module?.ects ?? sm.custom_ects ?? 0} ECTS</span>
        {sm.module?.pruefungsart && <PruefungsartChip kuerzel={sm.module.pruefungsart} regelwerk={regelwerk} />}
        {sm.module?.sws && <span>{t("sws", { n: sm.module.sws })}</span>}
      </div>

      {sm.prerequisites_met === false && status !== "PASSED" && <Hinweis art="warnung">{t("prerequisitesHint")}</Hinweis>}
      {sm.hinweise.filter((h) => h !== "VORAUSSETZUNG").map((h) => <Hinweis key={h} art="warnung">{tHint(h)}</Hinweis>)}
      {sm.wiederholen_bis && <Hinweis>{t("retakeUntil", { sem: semesterLabel(sm.wiederholen_bis, locale) })}</Hinweis>}
      {sm.verbesserung_moeglich && <Hinweis>{t("improvementPossible")}</Hinweis>}

      {sm.ist_abgeleitet ? (
        <Hinweis>{t("derived")}</Hinweis>
      ) : (
        <>
          <div className="grid gap-4 sm:grid-cols-2">
            <div className="space-y-1.5">
              <Label htmlFor="modal-status">{t("status")}</Label>
              <Select id="modal-status" value={status} onChange={(e) => handleStatus(e.target.value as StudiengangStatus)}>
                {STATUS_OPTIONS.map((s) => <option key={s} value={s}>{tStatus(s)}</option>)}
              </Select>
            </div>

            {benotet && noten.length > 0 && (
              <div className="space-y-1.5">
                <Label htmlFor="modal-note">{t("note")}</Label>
                <Select id="modal-note" value={note ?? ""} onChange={(e) => setze({ note: e.target.value ? Number(e.target.value) : null })}>
                  <option value="">{t("noteSelect")}</option>
                  {noten.map((n) => <option key={n} value={n}>{formatNote(n, locale)}</option>)}
                </Select>
              </div>
            )}

            <div className="space-y-1.5">
              <Label htmlFor="modal-semester">{t("semester")}</Label>
              <Select id="modal-semester" value={werte.semester ?? ""} onChange={(e) => setze({ semester: e.target.value || null })}>
                <option value="">
                  {sm.geplant_fuer && sm.semester === null
                    ? t("semesterAutoNow", { sem: semesterLabel(sm.geplant_fuer, locale) })
                    : t("semesterAuto")}
                </option>
                {semester.map((code, i) => (
                  <option key={code} value={code}>{t("semesterOption", { sem: semesterLabel(code, locale), n: i + 1 })}</option>
                ))}
              </Select>
            </div>

            <div className="space-y-1.5">
              <Label htmlFor="modal-attempts">{t("failedAttempts", { max: sm.max_versuche })}</Label>
              <Select id="modal-attempts" value={fehlversuche} onChange={(e) => setze({ fehlversuche: Number(e.target.value) })}>
                {versuchOptionen.map((n) => <option key={n} value={n}>{n}</option>)}
              </Select>
            </div>

            {fehlversuche > 0 && status !== "PASSED" && (
              <div className="space-y-1.5">
                <Label htmlFor="modal-failed-in">{t("failedIn")}</Label>
                <Select id="modal-failed-in" value={werte.fehlversuch_semester ?? ""} onChange={(e) => setze({ fehlversuch_semester: e.target.value || null })}>
                  <option value="">{t("failedInAuto")}</option>
                  {semester.slice(0, program.fachsemester).map((code) => <option key={code} value={code}>{semesterLabel(code, locale)}</option>)}
                </Select>
              </div>
            )}
          </div>

          {!benotet && <p className="text-sm text-muted-foreground">{t("noteUngraded")}</p>}
          {failed && fehlversuche >= sm.max_versuche && <Hinweis art="fehler">{t("finallyFailed")}</Hinweis>}

          {mitTermin && (
            <fieldset className="grid grid-cols-2 gap-4 rounded-lg border p-4">
              <legend className="px-1 text-sm font-medium">{t("exam")}</legend>
              <div className="col-span-2 space-y-1.5">
                <Label htmlFor="modal-date">{t("examDate")}</Label>
                <Input id="modal-date" type="date" value={werte.pruefungs_datum ?? ""} onChange={(e) => setze({ pruefungs_datum: e.target.value || null })} />
              </div>
              {zeitfeld("pruefung_von", t("examFrom"))}
              {zeitfeld("pruefung_bis", t("examTo"))}
              {textfeld("pruefung_ort", t("examRoom"))}
              {textfeld("pruefer", t("examiner"))}
            </fieldset>
          )}

          {kategorien.length > 0 && (
            <div className="space-y-1.5">
              <Label htmlFor="modal-category">{t("category")}</Label>
              <Select id="modal-category" value={werte.kategorie ?? ""} onChange={(e) => setze({ kategorie: e.target.value || null })}>
                <option value="">{t("categoryNone")}</option>
                {kategorien.map((k) => <option key={k.key} value={k.key}>{localText(k.name, locale)}</option>)}
              </Select>
            </div>
          )}

          {waehlbar && (
            <div className="space-y-1.5">
              <Label htmlFor="modal-counts">{t("counts")}</Label>
              <Select
                id="modal-counts"
                value={String(werte.zaehlt)}
                onChange={(e) => setze({ zaehlt: e.target.value === "null" ? null : e.target.value === "true" })}
              >
                <option value="null">{t("countsAuto")}</option>
                <option value="true">{t("countsYes")}</option>
                <option value="false">{t("countsNo")}</option>
              </Select>
            </div>
          )}
        </>
      )}

      {fehler && <Hinweis art="fehler">{fehler.message || t("saveError")}</Hinweis>}
    </Dialog>
  );
}
