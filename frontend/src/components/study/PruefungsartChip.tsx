"use client";

import { useLocale } from "next-intl";
import { cn } from "@/lib/utils";
import { pruefungsart } from "@/lib/regelwerk";
import type { Regelwerk } from "@/types/study";

export function PruefungsartChip({ kuerzel, regelwerk }: { kuerzel: string; regelwerk: Regelwerk }) {
  const { name, color } = pruefungsart(regelwerk, kuerzel, useLocale());
  return (
    <span className={cn("inline-flex items-center rounded-full px-2 py-0.5 text-[11px] font-medium leading-4", color)}>
      {name}
    </span>
  );
}
