"use client";

import { useUserModules, useUserProgram } from "@/hooks/queries/study";
import { alleModule } from "@/lib/module";
import { ModuleModal } from "./ModuleModal";

/** Öffnet den Modul-Dialog von überall in der App nur mit der ID. */
export function ModuleDialog({ id, onClose }: { id: string; onClose: () => void }) {
  const { data: gruppen } = useUserModules();
  const { data: program } = useUserProgram();
  const alle = alleModule(gruppen);
  const sm = alle.find((m) => m.id === id);
  if (!sm || !program) return null;
  const parent = sm.parent_module_id ? alle.find((m) => m.module_id === sm.parent_module_id) : undefined;
  return (
    <ModuleModal
      key={id}
      studentModule={sm}
      parentKuerzel={parent?.module?.kuerzel ?? null}
      program={program}
      onClose={onClose}
    />
  );
}
