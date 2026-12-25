"use client";

import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useLocale, useTranslations } from "next-intl";
import { Button } from "@/components/ui/button";
import { Hinweis } from "@/components/ui/feedback";
import { Input } from "@/components/ui/input";
import { useAdminPrograms } from "@/hooks/admin/useAdminPrograms";
import { AdminError, adminGet, adminMutate } from "@/lib/adminFetch";
import { semesterLabel } from "@/lib/semesterUtils";
import type { AdminSemesterkalender } from "@/types/admin";
import { AdminFormModal } from "./AdminFormModal";

const VORLAGE = { vorlesungszeit: null, unterbrechungen: [], termine: [], beitrag: [], vorlaeufig: true, quelle: null };

interface Entwurf {
  neu: boolean;
  semester: string;
  program_id: string | null;
  json: string;
}

/** Vorlesungszeiten, Fristen und Beiträge je Semester. Neue Semester brauchen dadurch keinen neuen Code. */
export function SemesterCalendars({ universityId }: { universityId: string }) {
  const t = useTranslations("admin.universities.calendar");
  const tc = useTranslations("admin.common");
  const locale = useLocale();
  const client = useQueryClient();
  const schluessel = ["admin-semesterkalender", universityId];
  const basis = `universities/${universityId}/semesterkalender`;
  const { data: kalender = [], isError } = useQuery({ queryKey: schluessel, queryFn: () => adminGet<AdminSemesterkalender[]>(basis) });
  const { data: programs = [] } = useAdminPrograms();
  const [entwurf, setEntwurf] = useState<Entwurf | null>(null);

  const speichern = useMutation({
    mutationFn: async ({ semester, program_id, json }: Entwurf) => {
      let body: unknown;
      try {
        body = JSON.parse(json);
      } catch {
        throw new Error(t("invalidJson"));
      }
      await adminMutate(`${basis}/${semester.trim().toUpperCase()}${program_id ? `?program_id=${program_id}` : ""}`, "PUT", { body });
    },
    onSuccess: () => {
      client.invalidateQueries({ queryKey: schluessel });
      setEntwurf(null);
    },
  });
  const oeffne = (neu: Entwurf) => {
    speichern.reset();
    setEntwurf(neu);
  };
  const fehler = speichern.error instanceof AdminError ? speichern.error.detail : speichern.error?.message;

  return (
    <>
      <p className="pb-2 text-xs text-muted-foreground">{t("description")}</p>
      {isError && <Hinweis art="fehler">{t("loadError")}</Hinweis>}
      <ul className="divide-y">
        {kalender.map((k) => (
          <li key={`${k.semester}-${k.program_id}`} className="flex items-center justify-between gap-3 py-2 text-sm">
            <span>
              <span className="font-medium">{semesterLabel(k.semester, locale)}</span>{" "}
              <span className="text-xs text-muted-foreground">
                {k.program_id ? programs.find((p) => p.id === k.program_id)?.name : t("wholeUniversity")}
                {k.daten.vorlaeufig === true && ` · ${t("provisional")}`}
              </span>
            </span>
            <Button size="sm" variant="ghost" onClick={() => oeffne({ neu: false, semester: k.semester, program_id: k.program_id, json: JSON.stringify(k.daten, null, 2) })}>
              {tc("edit")}
            </Button>
          </li>
        ))}
      </ul>
      <Button size="sm" variant="outline" className="mt-2" onClick={() => oeffne({ neu: true, semester: "", program_id: null, json: JSON.stringify(VORLAGE, null, 2) })}>
        {t("add")}
      </Button>

      <AdminFormModal
        open={entwurf !== null}
        onClose={() => setEntwurf(null)}
        title={entwurf?.neu ? t("add") : t("edit")}
        onSubmit={() => entwurf && speichern.mutate(entwurf)}
        loading={speichern.isPending}
        submitDisabled={!entwurf?.semester.trim()}
        wide
      >
        {entwurf && (
          <div className="space-y-3">
            <div className="space-y-1">
              <label htmlFor="calendar-semester" className="text-sm font-medium">{t("semester")}</label>
              <Input id="calendar-semester" placeholder="2027S" disabled={!entwurf.neu} value={entwurf.semester} onChange={(e) => setEntwurf({ ...entwurf, semester: e.target.value })} />
            </div>
            <div className="space-y-1">
              <label htmlFor="calendar-json" className="text-sm font-medium">{t("data")}</label>
              <textarea
                id="calendar-json" rows={18} spellCheck={false} value={entwurf.json}
                onChange={(e) => setEntwurf({ ...entwurf, json: e.target.value })}
                className="w-full rounded-md border bg-background px-3 py-2 font-mono text-xs focus:outline-none focus:ring-2 focus:ring-ring"
              />
            </div>
            {fehler && <Hinweis art="fehler"><span className="whitespace-pre-line">{fehler}</span></Hinweis>}
          </div>
        )}
      </AdminFormModal>
    </>
  );
}
