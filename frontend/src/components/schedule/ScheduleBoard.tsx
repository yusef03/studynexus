"use client";

import { useState } from "react";
import { ChevronLeft, ChevronRight, Download, Plus } from "lucide-react";
import { useLocale, useTranslations } from "next-intl";
import { TaskModal } from "@/components/kanban/TaskModal";
import { ModuleDialog } from "@/components/study/ModuleDialog";
import { Button } from "@/components/ui/button";
import { Hinweis, Laden } from "@/components/ui/feedback";
import { useEvents, useKalender, useTasks } from "@/hooks/queries/planer";
import { formatZeitraum, montag as montagVon, plusTage } from "@/lib/datum";
import { semesterLabel } from "@/lib/semesterUtils";
import { wocheImSemester } from "@/lib/woche";
import type { Termin } from "@/types/kalender";
import { EventModal } from "./EventModal";
import { WeekAgenda } from "./WeekAgenda";
import { WeekGrid } from "./WeekGrid";

type Offen =
  | { art: "neu"; tag: string; zeit?: string }
  | { art: "termin" | "modul" | "aufgabe"; id: string };

export function ScheduleBoard({ heute }: { heute: string }) {
  const t = useTranslations("dashboard.schedule");
  const locale = useLocale();
  const [montag, setMontag] = useState(montagVon(heute));
  const [versteckte, setVersteckte] = useState(false);
  const [offen, setOffen] = useState<Offen | null>(null);
  const { data: kalender, isError } = useKalender(montag, plusTage(montag, 6));
  const { data: events = [] } = useEvents();
  const { data: tasks = [] } = useTasks();

  const schliessen = () => setOffen(null);
  const oeffne = (x: Termin) => {
    if (x.event_id) setOffen({ art: "termin", id: x.event_id });
    else if (x.art === "PRUEFUNG" && x.student_module_id) setOffen({ art: "modul", id: x.student_module_id });
    else if (x.art === "AUFGABE") setOffen({ art: "aufgabe", id: x.id.replace("aufgabe-", "") });
  };

  const termine = (kalender?.termine ?? []).filter((x) => versteckte || !x.versteckt);
  const woche = kalender && wocheImSemester(montag, kalender.semester);
  const event = offen?.art === "termin" ? events.find((e) => e.id === offen.id) : undefined;
  const task = offen?.art === "aufgabe" ? tasks.find((x) => x.id === offen.id) : undefined;

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center gap-2">
        <div className="flex items-center gap-1">
          <Button variant="outline" size="icon" onClick={() => setMontag(plusTage(montag, -7))} aria-label={t("previousWeek")}><ChevronLeft className="h-4 w-4" /></Button>
          <Button variant="outline" onClick={() => setMontag(montagVon(heute))}>{t("today")}</Button>
          <Button variant="outline" size="icon" onClick={() => setMontag(plusTage(montag, 7))} aria-label={t("nextWeek")}><ChevronRight className="h-4 w-4" /></Button>
        </div>
        <div className="mr-auto pl-1">
          <p className="text-sm font-semibold">{formatZeitraum(montag, plusTage(montag, 6), locale)}</p>
          {woche && (
            <p className="text-xs text-muted-foreground">
              {semesterLabel(woche.info.code, locale)} · {woche.woche ? t("lectureWeek", { n: woche.woche }) : t("noLectures")}
              {woche.info.vorlaeufig && ` · ${t("provisional")}`}
            </p>
          )}
        </div>
        <Button variant="outline" asChild>
          <a href={`/api/me/kalender/export.ics?sprache=${locale}`} download title={t("exportHint")}><Download className="mr-2 h-4 w-4" />{t("export")}</a>
        </Button>
        <Button onClick={() => setOffen({ art: "neu", tag: heute >= montag && heute <= plusTage(montag, 6) ? heute : montag })}>
          <Plus className="mr-2 h-4 w-4" />{t("newEvent")}
        </Button>
      </div>

      {isError && <Hinweis art="fehler">{t("loadError")}</Hinweis>}
      {!kalender && !isError && <Laden text={t("loading")} />}
      {kalender && (
        <>
          <div className="hidden md:block">
            <WeekGrid montag={montag} heute={heute} termine={termine} onTermin={oeffne} onLuecke={(tag, zeit) => setOffen({ art: "neu", tag, zeit })} />
          </div>
          <div className="md:hidden">
            <WeekAgenda von={montag} tage={7} heute={heute} termine={termine} onTermin={oeffne} leer={t("empty")} />
          </div>
        </>
      )}
      <label className="flex w-fit cursor-pointer items-center gap-2 text-sm text-muted-foreground">
        <input type="checkbox" checked={versteckte} onChange={(e) => setVersteckte(e.target.checked)} />
        {t("showHidden")}
      </label>

      {offen?.art === "neu" && kalender && (
        <EventModal tag={offen.tag} zeit={offen.zeit} semester={woche?.info.code ?? kalender.aktuelles_semester} onClose={schliessen} />
      )}
      {event && <EventModal event={event} tag={montag} semester={event.semester} onClose={schliessen} />}
      {task && <TaskModal task={task} onClose={schliessen} />}
      {offen?.art === "modul" && <ModuleDialog id={offen.id} onClose={schliessen} />}
    </div>
  );
}
