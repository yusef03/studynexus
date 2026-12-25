"use client";

import { keepPreviousData, useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { api, ApiError } from "@/lib/api";
import type { Event, EventInput } from "@/types/event";
import type { Kalender } from "@/types/kalender";
import type { Task, TaskCreate, TaskUpdate } from "@/types/task";

/** Beginnt mit "studium", weil auch Prüfungen aus den Modulen im Kalender stehen. */
const KALENDER = ["studium", "kalender"];
const EVENTS = ["events"];
const TASKS = ["tasks"];

export function useKalender(von: string, bis: string) {
  return useQuery({
    queryKey: [...KALENDER, von, bis],
    queryFn: () => api<Kalender>(`me/kalender?von=${von}&bis=${bis}`),
    placeholderData: keepPreviousData,
  });
}

export function useEvents() {
  return useQuery({ queryKey: EVENTS, queryFn: () => api<Event[]>("mission/events") });
}

/** Titel des Termins, mit dem sich der neue überschneidet, sonst null. */
export function kollisionMit(fehler: Error | null): string | null {
  const [, titel] = fehler instanceof ApiError && fehler.status === 409 ? fehler.message.split("|COLLISION|") : [];
  return titel ?? null;
}

function useAenderung<Eingabe, Ergebnis>(schluessel: string[], mutationFn: (eingabe: Eingabe) => Promise<Ergebnis>) {
  const client = useQueryClient();
  return useMutation<Ergebnis, Error, Eingabe>({
    mutationFn,
    onSettled: () => {
      client.invalidateQueries({ queryKey: schluessel });
      client.invalidateQueries({ queryKey: KALENDER });
    },
  });
}

interface EventSpeichern {
  /** null = neuer Termin */
  id: string | null;
  json: EventInput;
  /** Auch bei einer Überschneidung speichern */
  trotzdem: boolean;
}

export function useSaveEvent() {
  return useAenderung(EVENTS, ({ id, trotzdem, json }: EventSpeichern) =>
    api<Event>(`mission/events${id ? `/${id}` : ""}?force=${trotzdem}`, { method: id ? "PUT" : "POST", json }),
  );
}

export function useDeleteEvent() {
  return useAenderung(EVENTS, (id: string) => api(`mission/events/${id}`, { method: "DELETE" }));
}

export function useTasks() {
  return useQuery({ queryKey: TASKS, queryFn: () => api<Task[]>("mission/tasks") });
}

export function useSaveTask() {
  return useAenderung(TASKS, ({ id, json }: { id: string | null; json: TaskCreate | TaskUpdate }) =>
    api<Task>(`mission/tasks${id ? `/${id}` : ""}`, { method: id ? "PUT" : "POST", json }),
  );
}

export function useDeleteTask() {
  return useAenderung(TASKS, (id: string) => api(`mission/tasks/${id}`, { method: "DELETE" }));
}
