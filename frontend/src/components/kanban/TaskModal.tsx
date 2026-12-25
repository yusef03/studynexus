"use client";

import { useState } from "react";
import { useTranslations } from "next-intl";
import { ModuleSelect } from "@/components/study/ModuleSelect";
import { Button } from "@/components/ui/button";
import { Dialog } from "@/components/ui/dialog";
import { Hinweis } from "@/components/ui/feedback";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select } from "@/components/ui/select";
import { useDeleteTask, useSaveTask } from "@/hooks/queries/planer";
import { kalendertag } from "@/lib/datum";
import { TASK_PRIORITIES, TASK_STATUS, type Task, type TaskCreate, type TaskPriority, type TaskStatus } from "@/types/task";

/** Ohne `task` wird eine neue Aufgabe angelegt. */
export function TaskModal({ task, onClose }: { task?: Task; onClose: () => void }) {
  const t = useTranslations("dashboard.kanban.modal");
  const tBoard = useTranslations("dashboard.kanban");
  const [w, setW] = useState({
    title: task?.title ?? "",
    description: task?.description ?? "",
    status: task?.status ?? ("TODO" as TaskStatus),
    priority: task?.priority ?? ("MEDIUM" as TaskPriority),
    due: task?.due_date ? kalendertag(new Date(task.due_date)) : "",
    module_id: task?.module_id ?? null,
    is_submission: task?.is_submission ?? false,
  });
  const setze = (neu: Partial<typeof w>) => setW((alt) => ({ ...alt, ...neu }));
  const speichern = useSaveTask();
  const loeschen = useDeleteTask();
  const busy = speichern.isPending || loeschen.isPending;
  const fehler = speichern.error ?? loeschen.error;

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const { due, description, ...rest } = w;
    const json: TaskCreate = {
      ...rest,
      description: description.trim() || null,
      due_date: due ? new Date(`${due}T23:59:00`).toISOString() : null, // bis zum Ende des Tages
    };
    speichern.mutate({ id: task?.id ?? null, json }, { onSuccess: onClose });
  };

  return (
    <Dialog
      title={task ? t("editTitle") : t("newTitle")}
      onClose={onClose}
      footer={
        <>
          {task && (
            <Button variant="ghost" className="mr-auto text-destructive" disabled={busy} onClick={() => loeschen.mutate(task.id, { onSuccess: onClose })}>
              {t("deleteBtn")}
            </Button>
          )}
          <Button variant="outline" onClick={onClose} disabled={busy}>{t("cancelBtn")}</Button>
          <Button type="submit" form="task-form" disabled={busy}>{speichern.isPending ? t("savingBtn") : t("saveBtn")}</Button>
        </>
      }
    >
      <form id="task-form" onSubmit={handleSubmit} className="space-y-4">
        <div className="space-y-1.5">
          <Label htmlFor="task-title">{t("titleLabel")}</Label>
          <Input id="task-title" required maxLength={300} value={w.title} onChange={(e) => setze({ title: e.target.value })} />
        </div>
        <div className="space-y-1.5">
          <Label htmlFor="task-description">{t("descLabel")}</Label>
          <textarea
            id="task-description"
            maxLength={10_000}
            value={w.description}
            onChange={(e) => setze({ description: e.target.value })}
            className="min-h-20 w-full rounded-md border border-input bg-background px-3 py-2 text-base focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring md:text-sm"
          />
        </div>
        <div className="grid gap-4 sm:grid-cols-2">
          <div className="space-y-1.5">
            <Label htmlFor="task-due">{t("dueDateLabel")}</Label>
            <Input id="task-due" type="date" value={w.due} onChange={(e) => setze({ due: e.target.value })} />
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="task-module">{t("moduleLabel")}</Label>
            <ModuleSelect id="task-module" value={w.module_id} onChange={(module_id) => setze({ module_id })} />
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="task-status">{t("statusLabel")}</Label>
            <Select id="task-status" value={w.status} onChange={(e) => setze({ status: e.target.value as TaskStatus })}>
              {TASK_STATUS.map((s) => <option key={s} value={s}>{tBoard(`columns.${s}`)}</option>)}
            </Select>
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="task-priority">{t("priorityLabel")}</Label>
            <Select id="task-priority" value={w.priority} onChange={(e) => setze({ priority: e.target.value as TaskPriority })}>
              {TASK_PRIORITIES.map((p) => <option key={p} value={p}>{tBoard(`priorities.${p}`)}</option>)}
            </Select>
          </div>
        </div>
        <label className="flex cursor-pointer items-center gap-2 text-sm">
          <input type="checkbox" checked={w.is_submission} onChange={(e) => setze({ is_submission: e.target.checked })} />
          {t("isSubmissionLabel")}
        </label>
        {fehler && <Hinweis art="fehler">{fehler.message || t("saveError")}</Hinweis>}
      </form>
    </Dialog>
  );
}
