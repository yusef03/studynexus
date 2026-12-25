"use client";

import { RotateCcw } from "lucide-react";
import { useLocale, useTranslations } from "next-intl";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import { Select } from "@/components/ui/select";
import { useResetPlan, useSaveProgram, useUserProgram } from "@/hooks/queries/study";
import { semesterLabel } from "@/lib/semesterUtils";
import type { PlanResponse } from "@/types/study";

const STUFEN = [6, 12, 18, 24, 30, 36, 42];

/** Wann man fertig wird und wie schnell der Planer rechnen soll. */
export function PlanSummary({ plan }: { plan: PlanResponse }) {
  const t = useTranslations("dashboard.studyPlan");
  const locale = useLocale();
  const { data: program } = useUserProgram();
  const speichern = useSaveProgram(false);
  const zuruecksetzen = useResetPlan();

  const vorgabe = program?.regelwerk.planung.ects_pro_semester;
  const eigenes = program?.ects_pro_semester ?? null;
  const stufen = [...new Set([...STUFEN, ...(eigenes ? [eigenes] : [])])].sort((a, b) => a - b);
  const mehr = (plan.abschluss_fachsemester ?? 0) - plan.regelstudienzeit;

  return (
    <div className="flex flex-wrap items-end justify-between gap-4 rounded-xl border bg-card shadow-sm p-4">
      <div>
        <p className="text-xs text-muted-foreground">{t("graduation")}</p>
        <p className="text-lg font-semibold">
          {plan.abschluss_semester && plan.abschluss_fachsemester
            ? t("graduationIn", { sem: semesterLabel(plan.abschluss_semester, locale), n: plan.abschluss_fachsemester })
            : t("graduationUnknown")}
        </p>
        <p className="text-xs text-muted-foreground">
          {mehr > 0 ? t("longer", { n: plan.regelstudienzeit, more: mehr }) : t("regular", { n: plan.regelstudienzeit })}
        </p>
      </div>
      {program && (
        <div className="flex flex-wrap items-end gap-2">
          <div className="space-y-1.5">
            <Label htmlFor="plan-tempo" className="text-xs text-muted-foreground">{t("pace")}</Label>
            <Select
              id="plan-tempo"
              value={eigenes ?? ""}
              disabled={speichern.isPending}
              onChange={(e) =>
                speichern.mutate({
                  exam_regulation_id: program.exam_regulation_id,
                  start_semester: program.start_semester,
                  ects_pro_semester: e.target.value ? Number(e.target.value) : null,
                })
              }
            >
              <option value="">{t("paceDefault", { n: vorgabe ?? plan.ects_pro_semester })}</option>
              {stufen.map((n) => <option key={n} value={n}>{t("paceOption", { n })}</option>)}
            </Select>
          </div>
          <Button variant="outline" onClick={() => zuruecksetzen.mutate()} disabled={zuruecksetzen.isPending} title={t("resetHint")}>
            <RotateCcw className="mr-2 h-4 w-4" />{t("reset")}
          </Button>
        </div>
      )}
    </div>
  );
}
