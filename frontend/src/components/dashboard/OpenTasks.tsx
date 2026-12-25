"use client";

import { useState } from "react";
import { ListTodo, Plus } from "lucide-react";
import { useLocale, useTranslations } from "next-intl";
import { TaskModal } from "@/components/kanban/TaskModal";
import { useTasks } from "@/hooks/queries/planer";
import { formatTag, kalendertag } from "@/lib/datum";
import { cn } from "@/lib/utils";
import { TASK_PRIORITIES, type Task } from "@/types/task";
import { Karte } from "./Karte";

const ANZAHL = 6;
const faellig = (t: Task) => (t.due_date ? kalendertag(new Date(t.due_date)) : null);

/** Fällige zuerst, danach nach Priorität. */
function reihenfolge(a: Task, b: Task): number {
  return (faellig(a) ?? "9999").localeCompare(faellig(b) ?? "9999")
    || TASK_PRIORITIES.indexOf(b.priority) - TASK_PRIORITIES.indexOf(a.priority);
}

export function OpenTasks({ heute }: { heute: string }) {
  const t = useTranslations("dashboard.widgets.tasks");
  const locale = useLocale();
  const { data: tasks = [] } = useTasks();
  const [offen, setOffen] = useState<Task | "neu" | null>(null);
  const liste = tasks.filter((x) => x.status !== "DONE").sort(reihenfolge);

  return (
    <Karte
      Icon={ListTodo}
      title={t("title")}
      aside={<button type="button" onClick={() => setOffen("neu")} className="flex items-center gap-1 text-primary hover:underline"><Plus className="h-3 w-3" />{t("add")}</button>}
    >
      {liste.length === 0 && <p className="text-sm text-muted-foreground">{t("none")}</p>}
      <ul className="divide-y">
        {liste.slice(0, ANZAHL).map((x) => {
          const tag = faellig(x);
          return (
            <li key={x.id}>
              <button type="button" onClick={() => setOffen(x)} className="flex w-full items-baseline justify-between gap-3 py-2 text-left text-sm hover:text-primary">
                <span className="min-w-0 truncate">{x.title}</span>
                {tag && (
                  <span className={cn("shrink-0 text-xs text-muted-foreground", tag <= heute && "font-medium text-red-600 dark:text-red-400")}>
                    {tag < heute ? t("overdue") : tag === heute ? t("today") : formatTag(tag, locale, { day: "numeric", month: "short" })}
                  </span>
                )}
              </button>
            </li>
          );
        })}
      </ul>
      {liste.length > ANZAHL && <p className="mt-2 text-xs text-muted-foreground">{t("more", { n: liste.length - ANZAHL })}</p>}
      {offen && <TaskModal task={offen === "neu" ? undefined : offen} onClose={() => setOffen(null)} />}
    </Karte>
  );
}
