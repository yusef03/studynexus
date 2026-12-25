"use client";

import { useState } from "react";
import {
  DndContext, DragOverlay, KeyboardSensor, PointerSensor, rectIntersection, useDraggable, useDroppable, useSensor, useSensors,
  type DragEndEvent,
} from "@dnd-kit/core";
import { CalendarDays, FileText, GripVertical, Plus } from "lucide-react";
import { useLocale, useTranslations } from "next-intl";
import { Button } from "@/components/ui/button";
import { Hinweis, Laden } from "@/components/ui/feedback";
import { useSaveTask, useTasks } from "@/hooks/queries/planer";
import { useUserModules } from "@/hooks/queries/study";
import { findeModulName } from "@/lib/module";
import { cn } from "@/lib/utils";
import { TASK_STATUS, type Task, type TaskPriority, type TaskStatus } from "@/types/task";
import { TaskModal } from "./TaskModal";

const PRIO: Record<TaskPriority, string> = {
  LOW: "bg-muted text-muted-foreground",
  MEDIUM: "bg-blue-100 text-blue-800 dark:bg-blue-900/50 dark:text-blue-200",
  HIGH: "bg-red-100 text-red-800 dark:bg-red-900/50 dark:text-red-200",
};

function Karte({ task, modul, onOpen, schwebt }: { task: Task; modul: string | null; onOpen?: () => void; schwebt?: boolean }) {
  const t = useTranslations("dashboard.kanban");
  const locale = useLocale();
  const { attributes, listeners, setNodeRef, isDragging } = useDraggable({ id: task.id, disabled: schwebt });
  return (
    <div ref={schwebt ? undefined : setNodeRef} className={cn("relative rounded-lg border bg-card shadow-sm", isDragging && "opacity-30", schwebt && "rotate-1 shadow-xl")}>
      <button type="button" onClick={onOpen} className="w-full p-3 text-left hover:bg-muted/40">
        <span className="block pr-6 text-sm font-medium">{task.title}</span>
        {modul && <span className="mt-0.5 block truncate text-xs text-muted-foreground">{modul}</span>}
        <span className="mt-2 flex flex-wrap items-center gap-1.5 text-xs">
          <span className={cn("rounded px-1.5 py-0.5 font-medium", PRIO[task.priority])}>{t(`priorities.${task.priority}`)}</span>
          {task.is_submission && <span className="flex items-center gap-1 rounded bg-muted px-1.5 py-0.5"><FileText className="h-3 w-3" />{t("submission")}</span>}
          {task.due_date && (
            <span className="flex items-center gap-1 text-muted-foreground">
              <CalendarDays className="h-3 w-3" />{new Date(task.due_date).toLocaleDateString(locale, { day: "2-digit", month: "2-digit" })}
            </span>
          )}
        </span>
      </button>
      <button
        type="button" {...attributes} {...listeners}
        className="absolute right-1.5 top-1.5 cursor-grab touch-none rounded p-1 text-muted-foreground/50 hover:bg-muted hover:text-foreground"
        aria-label={t("move", { title: task.title })}
      >
        <GripVertical className="h-4 w-4" />
      </button>
    </div>
  );
}

function Spalte({ status, anzahl, children }: { status: TaskStatus; anzahl: number; children: React.ReactNode }) {
  const t = useTranslations("dashboard.kanban.columns");
  const { setNodeRef, isOver } = useDroppable({ id: status });
  return (
    <section ref={setNodeRef} aria-label={t(status)} className={cn("flex min-w-[15rem] flex-1 snap-start flex-col lg:min-w-0 rounded-xl border bg-muted/20", isOver && "ring-2 ring-primary")}>
      <header className="flex items-center justify-between border-b px-4 py-3">
        <h2 className="text-sm font-semibold">{t(status)}</h2>
        <span className="rounded-full bg-muted px-2 py-0.5 text-xs text-muted-foreground">{anzahl}</span>
      </header>
      <div className="min-h-40 flex-1 space-y-2 p-3">{children}</div>
    </section>
  );
}

export function KanbanBoard() {
  const t = useTranslations("dashboard.kanban");
  const { data: tasks, isError } = useTasks();
  const { data: gruppen } = useUserModules();
  const verschieben = useSaveTask();
  const [offen, setOffen] = useState<Task | "neu" | null>(null);
  const [gezogen, setGezogen] = useState<Task | null>(null);
  const sensors = useSensors(useSensor(PointerSensor, { activationConstraint: { distance: 8 } }), useSensor(KeyboardSensor));

  if (isError) return <Hinweis art="fehler">{t("loadError")}</Hinweis>;
  if (!tasks) return <Laden text={t("loading")} />;

  // Eine laufende Verschiebung sofort zeigen
  const laufend = verschieben.isPending ? verschieben.variables : undefined;
  const statusVon = (task: Task) => (laufend?.id === task.id && laufend.json.status) || task.status;

  const handleDragEnd = ({ over }: DragEndEvent) => {
    setGezogen(null);
    if (gezogen && over && over.id !== statusVon(gezogen)) {
      verschieben.mutate({ id: gezogen.id, json: { status: over.id as TaskStatus } });
    }
  };

  return (
    <div className="space-y-4">
      <Button onClick={() => setOffen("neu")}><Plus className="mr-2 h-4 w-4" />{t("newTask")}</Button>
      {verschieben.isError && <Hinweis art="fehler">{verschieben.error.message || t("modal.saveError")}</Hinweis>}
      <DndContext
        id="aufgaben"
        sensors={sensors}
        collisionDetection={rectIntersection}
        onDragStart={({ active }) => setGezogen(tasks.find((x) => x.id === active.id) ?? null)}
        onDragEnd={handleDragEnd}
        onDragCancel={() => setGezogen(null)}
      >
        <div className="flex snap-x gap-4 overflow-x-auto pb-4">
          {TASK_STATUS.map((status) => {
            const spalte = tasks.filter((x) => statusVon(x) === status);
            return (
              <Spalte key={status} status={status} anzahl={spalte.length}>
                {spalte.map((x) => <Karte key={x.id} task={x} modul={findeModulName(gruppen, x.module_id)} onOpen={() => setOffen(x)} />)}
              </Spalte>
            );
          })}
        </div>
        <DragOverlay dropAnimation={null}>{gezogen && <Karte task={gezogen} modul={findeModulName(gruppen, gezogen.module_id)} schwebt />}</DragOverlay>
      </DndContext>
      {offen && <TaskModal task={offen === "neu" ? undefined : offen} onClose={() => setOffen(null)} />}
    </div>
  );
}
