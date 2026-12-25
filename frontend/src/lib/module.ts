import type { StudentModuleResponse, StudentModulesBySemester } from "@/types/study";

export const alleModule = (gruppen: StudentModulesBySemester[] = []) => gruppen.flatMap((g) => g.modules);

export const modulName = (sm: StudentModuleResponse) => sm.module?.name ?? sm.custom_name ?? "";

export function findeModulName(gruppen: StudentModulesBySemester[] | undefined, id: string | null): string | null {
  const sm = id && alleModule(gruppen).find((m) => m.id === id);
  return sm ? modulName(sm) : null;
}
