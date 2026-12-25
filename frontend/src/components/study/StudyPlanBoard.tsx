"use client";

import { useState } from "react";
import {
  DndContext, DragOverlay, KeyboardSensor, PointerSensor, rectIntersection, useDraggable, useDroppable, useSensor, useSensors,
  type DragEndEvent,
} from "@dnd-kit/core";
import { AlertTriangle, GripVertical, Plus } from "lucide-react";
import { useLocale, useTranslations } from "next-intl";
import { Hinweis, Laden } from "@/components/ui/feedback";
import { usePlan, useUpdateModule } from "@/hooks/queries/study";
import { formatTag } from "@/lib/datum";
import { formatNote } from "@/lib/regelwerk";
import { semesterLabel, semesterPlus } from "@/lib/semesterUtils";
import { cn } from "@/lib/utils";
import type { PlanEintrag, PlanResponse, PlanSemester, StudiengangStatus } from "@/types/study";
import { ModuleDialog } from "./ModuleDialog";
import { PlanSummary } from "./PlanSummary";

const RAND: Record<StudiengangStatus, string> = {
  PLANNED: "border-l-muted-foreground/30",
  REGISTERED: "border-l-blue-500",
  PASSED: "border-l-green-500",
  FAILED: "border-l-red-500",
};

function Karte({ eintrag: e, onOpen, schwebt }: { eintrag: PlanEintrag; onOpen?: () => void; schwebt?: boolean }) {
  const t = useTranslations("dashboard.studyPlan");
  const tStatus = useTranslations("dashboard.modules.status");
  const locale = useLocale();
  const name = e.name ?? t("openChoice");
  const { attributes, listeners, setNodeRef, isDragging } = useDraggable({
    id: e.student_module_id ?? "", disabled: !e.verschiebbar || schwebt, data: { name },
  });

  const info = [
    e.status !== "PLANNED" && tStatus(e.status),
    e.note !== null && formatNote(e.note, locale),
    e.versuch_nummer > 1 && e.status !== "PASSED" && t("attempt", { n: e.versuch_nummer }),
    e.pruefungs_datum && e.status === "REGISTERED" && formatTag(e.pruefungs_datum, locale, { day: "2-digit", month: "2-digit" }),
  ].filter(Boolean).join(" · ");

  return (
    <div
      ref={schwebt ? undefined : setNodeRef}
      className={cn(
        "relative rounded-lg border border-l-4 bg-card shadow-sm", RAND[e.status],
        e.offene_wahl && "border-dashed", isDragging && "opacity-30", schwebt && "rotate-1 shadow-xl",
      )}
    >
      <button type="button" onClick={onOpen} disabled={!onOpen} className="w-full p-3 text-left enabled:hover:bg-muted/40">
        <span className={cn("line-clamp-2 pr-6 text-sm font-medium", e.offene_wahl && "text-muted-foreground")}>{name}</span>
        <span className="mt-1.5 flex items-center justify-between gap-2 text-xs text-muted-foreground">
          <span>{[e.kuerzel, info].filter(Boolean).join(" · ")}</span>
          <span className="shrink-0">{e.ects} ECTS</span>
        </span>
        {e.wiederholen_bis && e.status !== "PASSED" && (
          <span className="mt-1.5 block text-xs text-muted-foreground">{t("retakeBy", { sem: semesterLabel(e.wiederholen_bis, locale) })}</span>
        )}
        {e.hinweise.map((h) => (
          <span key={h} className="mt-1.5 flex items-start gap-1 text-xs text-amber-700 dark:text-amber-400">
            <AlertTriangle className="mt-0.5 h-3 w-3 shrink-0" aria-hidden="true" />
            {t(`hints.${h}`)}
          </span>
        ))}
      </button>
      {e.verschiebbar && (
        <button
          type="button" {...attributes} {...listeners}
          className="absolute right-1.5 top-1.5 cursor-grab touch-none rounded p-1 text-muted-foreground/50 hover:bg-muted hover:text-foreground active:cursor-grabbing"
          aria-label={t("move", { name })}
        >
          <GripVertical className="h-4 w-4" />
        </button>
      )}
    </div>
  );
}

interface SpalteProps {
  id: string;
  titel: string;
  untertitel: string;
  ects: number;
  eintraege: PlanEintrag[];
  zustand: "vergangen" | "jetzt" | "kommt";
  onOpen: (id: string) => void;
}

function Spalte({ id, titel, untertitel, ects, eintraege, zustand, onOpen }: SpalteProps) {
  const t = useTranslations("dashboard.studyPlan");
  // Nachträglich in ein vergangenes Semester planen ergibt keinen Sinn
  const { setNodeRef, isOver } = useDroppable({ id, disabled: zustand === "vergangen" });
  return (
    <section
      ref={setNodeRef}
      aria-label={titel}
      aria-current={zustand === "jetzt" ? "date" : undefined}
      className={cn(
        "flex w-[17rem] shrink-0 snap-start flex-col rounded-xl border bg-muted/20",
        zustand === "jetzt" && "border-primary/60 bg-primary/5", isOver && "ring-2 ring-primary",
      )}
    >
      <header className="flex items-start justify-between gap-2 border-b px-4 py-3">
        <div>
          <h2 className="text-sm font-semibold">{titel}</h2>
          <p className="text-xs text-muted-foreground">{untertitel}{zustand === "jetzt" && ` · ${t("now")}`}</p>
        </div>
        <span className="rounded-full bg-primary/10 px-2 py-0.5 text-xs font-medium text-primary">{ects} ECTS</span>
      </header>
      <div className="min-h-32 flex-1 space-y-2 p-3">
        {eintraege.map((e, i) => (
          <Karte key={e.student_module_id ?? `offen-${i}`} eintrag={e} onOpen={e.student_module_id ? () => onOpen(e.student_module_id!) : undefined} />
        ))}
        {eintraege.length === 0 && zustand !== "vergangen" && (
          <p className="rounded-lg border-2 border-dashed py-6 text-center text-sm text-muted-foreground">{t("dropHere")}</p>
        )}
      </div>
    </section>
  );
}

/** Legt eine laufende Verschiebung schon über den Plan, bis das Backend neu gerechnet hat. */
function mitVerschiebung(plan: PlanResponse, extra: number, id: string | undefined, ziel: string | null | undefined): PlanSemester[] {
  const letztes = plan.semester[plan.semester.length - 1];
  const spalten = [
    ...plan.semester,
    ...Array.from({ length: extra }, (_, i): PlanSemester => ({
      semester: semesterPlus(letztes.semester, i + 1), fachsemester: letztes.fachsemester + i + 1, ects: 0, eintraege: [],
    })),
  ];
  const eintrag = plan.semester.flatMap((s) => s.eintraege).concat(plan.ohne_platz).find((e) => id && e.student_module_id === id);
  if (!eintrag || !ziel) return spalten;
  return spalten.map((s) => {
    const rest = s.eintraege.filter((e) => e !== eintrag);
    const eintraege = s.semester === ziel ? [...rest, eintrag] : rest;
    return { ...s, eintraege, ects: eintraege.reduce((summe, e) => summe + e.ects, 0) };
  });
}

/** Beim Öffnen steht das laufende Semester vorne, die alten liegen links davon. */
function zeigeLaufendesSemester(leiste: HTMLDivElement | null) {
  const spalte = leiste?.querySelector<HTMLElement>("[aria-current]");
  if (leiste && spalte) leiste.scrollLeft = spalte.offsetLeft - leiste.offsetLeft;
}

export function StudyPlanBoard() {
  const t = useTranslations("dashboard.studyPlan");
  const locale = useLocale();
  const { data: plan, isError } = usePlan();
  const verschieben = useUpdateModule();
  const [extra, setExtra] = useState(0);
  const [gezogen, setGezogen] = useState<PlanEintrag | null>(null);
  const [offen, setOffen] = useState<string | null>(null);
  const sensors = useSensors(useSensor(PointerSensor, { activationConstraint: { distance: 8 } }), useSensor(KeyboardSensor));

  if (isError) return <Hinweis art="fehler">{t("loadError")}</Hinweis>;
  if (!plan) return <Laden text={t("loading")} />;

  const laufend = verschieben.isPending ? verschieben.variables : undefined;
  const spalten = mitVerschiebung(plan, extra, laufend?.id, laufend?.semester);
  const jetzt = spalten.findIndex((s) => s.semester === plan.aktuelles_semester);

  const handleDragEnd = ({ active, over }: DragEndEvent) => {
    setGezogen(null);
    const von = spalten.find((s) => s.eintraege.some((e) => e.student_module_id === active.id))?.semester;
    if (over && over.id !== von) verschieben.mutate({ id: String(active.id), semester: String(over.id) });
  };

  return (
    <div className="space-y-4">
      <PlanSummary plan={plan} />
      {verschieben.isError && <Hinweis art="fehler">{verschieben.error.message || t("moveError")}</Hinweis>}
      {plan.ohne_platz.length > 0 && (
        <Hinweis art="warnung">
          {t("unplanned", { list: plan.ohne_platz.map((e) => e.name ?? t("openChoice")).join(", ") })}
        </Hinweis>
      )}
      <DndContext
        id="studienverlauf"
        sensors={sensors}
        collisionDetection={rectIntersection}
        onDragStart={({ active }) => setGezogen(spalten.flatMap((s) => s.eintraege).find((e) => e.student_module_id === active.id) ?? null)}
        onDragEnd={handleDragEnd}
        onDragCancel={() => setGezogen(null)}
      >
        <div ref={zeigeLaufendesSemester} className="flex snap-x gap-4 overflow-x-auto pb-4">
          {spalten.map((s, i) => (
            <Spalte
              key={s.semester}
              id={s.semester}
              titel={semesterLabel(s.semester, locale)}
              untertitel={t("semester", { n: s.fachsemester })}
              ects={s.ects}
              eintraege={s.eintraege}
              zustand={i < jetzt ? "vergangen" : i === jetzt ? "jetzt" : "kommt"}
              onOpen={setOffen}
            />
          ))}
          <button
            type="button"
            onClick={() => setExtra(extra + 1)}
            className="flex w-40 shrink-0 items-center justify-center gap-2 rounded-xl border-2 border-dashed text-sm font-medium text-muted-foreground hover:border-primary/50 hover:text-primary"
          >
            <Plus className="h-4 w-4" />{t("addSemester")}
          </button>
        </div>
        <DragOverlay dropAnimation={null}>{gezogen && <Karte eintrag={gezogen} schwebt />}</DragOverlay>
      </DndContext>
      {offen && <ModuleDialog id={offen} onClose={() => setOffen(null)} />}
    </div>
  );
}
