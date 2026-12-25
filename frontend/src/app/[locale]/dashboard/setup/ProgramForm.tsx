"use client";

import { useState } from "react";
import { useLocale, useTranslations } from "next-intl";
import { Button } from "@/components/ui/button";
import { Hinweis } from "@/components/ui/feedback";
import { Label } from "@/components/ui/label";
import { Select } from "@/components/ui/select";
import { useExamRegulations, useFaculties, usePrograms, useUniversities } from "@/hooks/queries/hochschulen";
import { useSaveProgram } from "@/hooks/queries/study";
import { semesterLabel, startSemesterOptionen } from "@/lib/semesterUtils";

type Feld = "university" | "faculty" | "program" | "examReg" | "startSemester";
const FELDER: Feld[] = ["university", "faculty", "program", "examReg", "startSemester"];
const PLATZHALTER = {
  university: "selectUniversity", faculty: "selectFaculty", program: "selectProgram", examReg: "selectExamReg", startSemester: "selectSemester",
} as const;

interface Option {
  id: string;
  text: string;
  standard?: boolean;
}

/** Eine Auswahl nach der anderen. Gibt es nur eine Möglichkeit, ist sie schon gewählt. */
export function ProgramForm({ neu, onSaved }: { neu: boolean; onSaved: () => void }) {
  const t = useTranslations("dashboard.setup");
  const locale = useLocale();
  const [wahl, setWahl] = useState<Partial<Record<Feld, string>>>({});
  const speichern = useSaveProgram(neu);

  const gewaehlt = (feld: Feld, optionen: Option[]) =>
    wahl[feld] ?? (optionen.length === 1 ? optionen[0].id : optionen.find((o) => o.standard)?.id ?? "");

  const unis = useUniversities();
  const uniOptionen = (unis.data ?? []).map((u) => ({ id: u.id, text: u.name }));
  const uni = gewaehlt("university", uniOptionen);
  const fakultaeten = useFaculties(uni);
  const fakultaetOptionen = (fakultaeten.data ?? []).map((f) => ({ id: f.id, text: f.name }));
  const fakultaet = gewaehlt("faculty", fakultaetOptionen);
  const studiengaenge = usePrograms(fakultaet);
  const studiengangOptionen = (studiengaenge.data ?? []).map((p) => ({ id: p.id, text: `${p.name} (${p.abschluss})` }));
  const studiengang = gewaehlt("program", studiengangOptionen);
  const ordnungen = useExamRegulations(studiengang);
  const ordnungOptionen = (ordnungen.data ?? []).map((er) => ({ id: er.id, text: er.version, standard: er.ist_aktuell }));

  const optionen: Record<Feld, Option[]> = {
    university: uniOptionen,
    faculty: fakultaetOptionen,
    program: studiengangOptionen,
    examReg: ordnungOptionen,
    startSemester: startSemesterOptionen().map((code) => ({ id: code, text: semesterLabel(code, locale) })),
  };
  const werte = Object.fromEntries(FELDER.map((f) => [f, gewaehlt(f, optionen[f])])) as Record<Feld, string>;
  const ladefehler = [unis, fakultaeten, studiengaenge, ordnungen].some((q) => q.isError);

  // Was danach kommt, hängt von der Auswahl davor ab und wird neu gewählt. Das Startsemester nicht.
  const waehle = (feld: Feld, wert: string) =>
    setWahl((alt) => {
      const davor = FELDER.slice(0, FELDER.indexOf(feld));
      const bleibt = Object.fromEntries([...davor, "startSemester" as const].map((f) => [f, alt[f]]));
      return { ...bleibt, [feld]: wert };
    });

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    speichern.mutate({ exam_regulation_id: werte.examReg, start_semester: werte.startSemester }, { onSuccess: onSaved });
  };

  return (
    <form onSubmit={handleSubmit} className="space-y-4">
      {ladefehler && <Hinweis art="fehler">{t("loadError")}</Hinweis>}
      {FELDER.map((feld) => (
        <div key={feld} className="space-y-1.5">
          <Label htmlFor={`setup-${feld}`}>{t(feld)}</Label>
          <Select id={`setup-${feld}`} required value={werte[feld]} disabled={optionen[feld].length === 0} onChange={(e) => waehle(feld, e.target.value)}>
            <option value="">{t(PLATZHALTER[feld])}</option>
            {optionen[feld].map((o) => <option key={o.id} value={o.id}>{o.text}</option>)}
          </Select>
        </div>
      ))}
      {speichern.isError && <Hinweis art="fehler">{speichern.error.message || t("saveError")}</Hinweis>}
      <Button type="submit" className="w-full" disabled={!werte.examReg || !werte.startSemester || speichern.isPending}>
        {speichern.isPending ? t("saving") : t("confirm")}
      </Button>
    </form>
  );
}
