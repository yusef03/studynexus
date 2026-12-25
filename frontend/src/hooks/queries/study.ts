"use client";

import { useMutation, useQuery, useQueryClient, type QueryClient } from "@tanstack/react-query";
import { api, ApiError } from "@/lib/api";
import type { Beitraege, Posten } from "@/types/beitrag";
import type { ImportErgebnis } from "@/types/import";
import type {
  ModuleResponse, ModulesBySemester, PlanResponse, StatsResponse, StudentModuleResponse, StudentModulesBySemester,
  UserProgramResponse,
} from "@/types/study";

/**
 * Alles hier hängt zusammen: Eine Note ändert Schnitt, Verlauf, Kalender und Zulassungen.
 * Deshalb haben alle Abfragen denselben Anfang und werden zusammen neu geladen.
 */
const STUDIUM = "studium";
export const neuLaden = (client: QueryClient) => client.invalidateQueries({ queryKey: [STUDIUM] });

export function useUserModules() {
  return useQuery({ queryKey: [STUDIUM, "module"], queryFn: () => api<StudentModulesBySemester[]>("me/modules") });
}

export function useUserStats() {
  return useQuery({ queryKey: [STUDIUM, "stats"], queryFn: () => api<StatsResponse>("me/stats") });
}

export function usePlan() {
  return useQuery({ queryKey: [STUDIUM, "plan"], queryFn: () => api<PlanResponse>("me/plan") });
}

/** null = noch kein Studiengang gewählt */
export function useUserProgram() {
  return useQuery({
    queryKey: [STUDIUM, "program"],
    queryFn: () =>
      api<UserProgramResponse>("me/program").catch((e) => {
        if (e instanceof ApiError && e.status === 404) return null;
        throw e;
      }),
  });
}

export function useBeitraege() {
  return useQuery({ queryKey: [STUDIUM, "beitraege"], queryFn: () => api<Beitraege>("me/beitraege") });
}

/** Alle Module einer Prüfungsordnung. */
export function useModuleCatalog(examRegulationId: string | undefined) {
  return useQuery({
    queryKey: ["moduleCatalog", examRegulationId],
    enabled: !!examRegulationId,
    queryFn: async (): Promise<ModuleResponse[]> => {
      const gruppen = await api<ModulesBySemester[]>(`exam-regulations/${examRegulationId}/modules`);
      return gruppen.flatMap((g) => g.modules).sort((a, b) => (a.kuerzel ?? a.name).localeCompare(b.kuerzel ?? b.name));
    },
    staleTime: 10 * 60 * 1000,
  });
}

/** Führt eine Änderung aus und lädt danach alles neu, was davon abhängen kann. */
function useAenderung<Eingabe, Ergebnis>(mutationFn: (eingabe: Eingabe) => Promise<Ergebnis>) {
  const client = useQueryClient();
  return useMutation<Ergebnis, Error, Eingabe>({ mutationFn, onSettled: () => neuLaden(client) });
}

export type ModulAenderung = Partial<
  Pick<
    StudentModuleResponse,
    | "status" | "note" | "fehlversuche" | "kategorie" | "zaehlt" | "semester" | "fehlversuch_semester"
    | "pruefungs_datum" | "pruefung_von" | "pruefung_bis" | "pruefung_ort" | "pruefer"
  >
>;

export function useUpdateModule() {
  return useAenderung(({ id, ...json }: ModulAenderung & { id: string }) =>
    api<StudentModuleResponse>(`me/modules/${id}`, { method: "PUT", json }),
  );
}

interface NeuesModul {
  module_id?: string;
  custom_name?: string;
  custom_ects?: number;
  custom_ist_benotet?: boolean;
  parent_module_id?: string;
  kategorie?: string | null;
}

export function useAddModule() {
  return useAenderung((json: NeuesModul) => api<StudentModuleResponse>("me/modules", { method: "POST", json }));
}

export function useRemoveModule() {
  return useAenderung((id: string) => api(`me/modules/${id}`, { method: "DELETE" }));
}

export function useResetPlan() {
  return useAenderung<void, void>(() => api("me/plan/zuruecksetzen", { method: "POST" }));
}

interface Studiengang {
  exam_regulation_id: string;
  start_semester: string;
  ects_pro_semester?: number | null;
}

export function useSaveProgram(neu: boolean) {
  return useAenderung((json: Studiengang) => api<UserProgramResponse>("me/program", { method: neu ? "POST" : "PUT", json }));
}

/** Ohne `anwenden` nur eine Vorschau, dann ändert sich nichts. */
export function useImport() {
  return useAenderung(({ datei, anwenden }: { datei: File; anwenden: boolean }) =>
    api<ImportErgebnis>(`me/import?anwenden=${anwenden}`, { method: "POST", datei }),
  );
}

export function useSaveBeitrag() {
  return useAenderung(({ semester, ...json }: { semester: string; posten: Posten[]; bezahlt: boolean }) =>
    api(`me/beitraege/${semester}`, { method: "PUT", json }),
  );
}

export function useResetBeitrag() {
  return useAenderung((semester: string) => api(`me/beitraege/${semester}`, { method: "DELETE" }));
}
