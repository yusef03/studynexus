"use client";

import { useState } from "react";
import { useLocale, useTranslations } from "next-intl";
import { Plus } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Hinweis, Laden } from "@/components/ui/feedback";
import { useUserModules, useUserProgram } from "@/hooks/queries/study";
import { formatTag } from "@/lib/datum";
import { alleModule } from "@/lib/module";
import { semesterLabel } from "@/lib/semesterUtils";
import { cn } from "@/lib/utils";
import { formatNote } from "@/lib/regelwerk";
import { AddModuleModal } from "@/components/study/AddModuleModal";
import { ModuleDialog } from "@/components/study/ModuleDialog";
import { PruefungsartChip } from "@/components/study/PruefungsartChip";
import type { Regelwerk, StudentModuleResponse, StudiengangStatus } from "@/types/study";

const STATUS_BADGE: Record<StudiengangStatus, string> = {
  PLANNED: "bg-gray-100 text-gray-700 dark:bg-gray-800 dark:text-gray-300",
  REGISTERED: "bg-blue-100 text-blue-700 dark:bg-blue-900 dark:text-blue-300",
  PASSED: "bg-green-100 text-green-700 dark:bg-green-900 dark:text-green-300",
  FAILED: "bg-red-100 text-red-700 dark:bg-red-900 dark:text-red-300",
};

interface RowProps {
  sm: StudentModuleResponse;
  regelwerk: Regelwerk | undefined;
  nested?: boolean;
  onSelect: () => void;
}

function ModuleRow({ sm, regelwerk, nested, onSelect }: RowProps) {
  const t = useTranslations("dashboard.modules");
  const tStatus = useTranslations("dashboard.modules.status");
  const locale = useLocale();

  return (
    <button
      onClick={onSelect}
      className={cn(
        "w-full flex items-center justify-between py-3 pr-4 text-left hover:bg-muted/50 transition-colors",
        nested ? "pl-8 bg-muted/20" : "pl-4",
      )}
    >
      <div className="flex flex-col gap-0.5 min-w-0">
        <span className="text-sm font-medium sm:truncate">{sm.module?.name ?? sm.custom_name ?? t("unknown")}</span>
        <div className="flex items-center gap-1.5 flex-wrap text-xs text-muted-foreground">
          {sm.module?.kuerzel && <span>{sm.module.kuerzel}</span>}
          {regelwerk && sm.module?.pruefungsart && (
            <PruefungsartChip kuerzel={sm.module.pruefungsart} regelwerk={regelwerk} />
          )}
          {sm.ist_abgeleitet && sm.faecher_noetig !== null && (
            <span>{t("subjectsProgress", { done: sm.faecher_bestanden ?? 0, total: sm.faecher_noetig })}</span>
          )}
          {sm.status === "PASSED" && sm.zaehlt_fuer_abschluss === false && <span>{t("notCounted")}</span>}
          {sm.endgueltig_nicht_bestanden ? (
            <span className="font-medium text-destructive">{t("finallyFailed")}</span>
          ) : (
            sm.fehlversuche > 0 && sm.status !== "PASSED" && <span>{t("failedAttempts", { n: sm.fehlversuche, max: sm.max_versuche })}</span>
          )}
          {sm.status === "REGISTERED" && sm.pruefungs_datum && <span>{t("examOn", { date: formatTag(sm.pruefungs_datum, locale) })}</span>}
        </div>
      </div>

      <div className="flex items-center gap-3 shrink-0 ml-4">
        <span className="text-xs text-muted-foreground whitespace-nowrap">
          {sm.module?.ects ?? sm.custom_ects ?? 0} ECTS
        </span>
        {sm.note !== null && (
          <span className="text-xs font-medium w-8 text-right">{formatNote(sm.note, locale)}</span>
        )}
        <span className={cn("inline-flex items-center rounded-full px-2 py-0.5 text-xs font-medium", STATUS_BADGE[sm.status])}>
          {tStatus(sm.status)}
        </span>
      </div>
    </button>
  );
}

export function ModuleList() {
  const t = useTranslations("dashboard.modules");
  const locale = useLocale();
  const { data: groups, isLoading, isError } = useUserModules();
  const { data: program } = useUserProgram();
  const [selected, setSelected] = useState<string | null>(null);
  const [showAddModal, setShowAddModal] = useState(false);

  if (isLoading) return <Laden text={t("loading")} />;
  if (isError) return <Hinweis art="fehler">{t("loadError")}</Hinweis>;

  const allModules = alleModule(groups);
  const catalogIds = new Set(allModules.map((sm) => sm.module_id).filter(Boolean));
  const isSubject = (sm: StudentModuleResponse) => !!sm.parent_module_id && catalogIds.has(sm.parent_module_id);

  // Eigene Fächer stehen eingerückt unter ihrem Sammelmodul
  const sections = (groups ?? [])
    .map((g) => ({ ...g, modules: g.modules.filter((sm) => !isSubject(sm)) }))
    .filter((g) => g.modules.length > 0);

  return (
    <>
      {program && (
        <Button variant="outline" size="sm" onClick={() => setShowAddModal(true)}>
          <Plus className="mr-2 h-4 w-4" />{t("addButton")}
        </Button>
      )}
      {sections.length === 0 && <p className="text-sm text-muted-foreground">{t("noModules")}</p>}

      <div className="space-y-6">
        {sections.map((group) => (
          <section key={group.semester ?? "offen"}>
            <h2 className="mb-2 flex items-baseline gap-2 text-sm font-semibold">
              {group.semester ? semesterLabel(group.semester, locale) : t("noSemester")}
              <span className="text-xs font-normal text-muted-foreground">
                {group.fachsemester !== null && t("semesterN", { n: group.fachsemester })}
                {group.semester !== null && group.semester === program?.aktuelles_semester && ` · ${t("now")}`}
              </span>
            </h2>
            <div className="divide-y overflow-hidden rounded-xl border bg-card shadow-sm">
              {group.modules.map((sm) => (
                <div key={sm.id} className="divide-y">
                  <ModuleRow sm={sm} regelwerk={program?.regelwerk} onSelect={() => setSelected(sm.id)} />
                  {sm.module_id &&
                    allModules
                      .filter((f) => f.parent_module_id === sm.module_id)
                      .map((f) => <ModuleRow key={f.id} sm={f} regelwerk={program?.regelwerk} nested onSelect={() => setSelected(f.id)} />)}
                </div>
              ))}
            </div>
          </section>
        ))}
      </div>

      {selected && <ModuleDialog id={selected} onClose={() => setSelected(null)} />}
      {showAddModal && program && (
        <AddModuleModal program={program} studentModules={allModules} onClose={() => setShowAddModal(false)} />
      )}
    </>
  );
}
