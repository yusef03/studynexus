"use client";

import { useState } from "react";
import { useLocale, useTranslations } from "next-intl";
import { ModuleSelect } from "@/components/study/ModuleSelect";
import { Button } from "@/components/ui/button";
import { Dialog } from "@/components/ui/dialog";
import { Hinweis } from "@/components/ui/feedback";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select } from "@/components/ui/select";
import { kollisionMit, useDeleteEvent, useSaveEvent } from "@/hooks/queries/planer";
import { minuten, uhrzeit, wochentag } from "@/lib/datum";
import { semesterLabel, semesterPlus } from "@/lib/semesterUtils";
import { EVENT_TYPES, type Event, type EventInput, type EventType } from "@/types/event";

interface Props {
  /** Fehlt bei einem neuen Termin */
  event?: Event;
  tag: string;
  zeit?: string;
  semester: string;
  onClose: () => void;
}

/** Üblicher Block von 90 Minuten */
function plus90(zeit: string): string {
  const min = Math.min(minuten(zeit) + 90, 23 * 60 + 59);
  return `${String(Math.floor(min / 60)).padStart(2, "0")}:${String(min % 60).padStart(2, "0")}`;
}

export function EventModal({ event, tag, zeit = "10:00", semester, onClose }: Props) {
  const t = useTranslations("dashboard.schedule.modal");
  const locale = useLocale();
  const [werte, setWerte] = useState<EventInput>(() =>
    event
      ? { ...event, start_time: uhrzeit(event.start_time) || null, end_time: uhrzeit(event.end_time) || null }
      : {
          title: "", event_type: "LECTURE", semester, is_recurring: true, day_of_week: wochentag(tag), event_date: tag,
          intervall_wochen: 1, gueltig_ab: null, gueltig_bis: null, start_time: zeit, end_time: plus90(zeit),
          location: null, lecturer: null, is_hidden: false, module_id: null,
        },
  );
  const speichern = useSaveEvent();
  const loeschen = useDeleteEvent();
  const setze = (neu: Partial<EventInput>) => {
    setWerte((alt) => ({ ...alt, ...neu }));
    speichern.reset(); // die Warnung galt für die alten Angaben
  };
  const ueberschneidung = kollisionMit(speichern.error);
  const busy = speichern.isPending || loeschen.isPending;
  const fehler = ueberschneidung ? loeschen.error : speichern.error ?? loeschen.error;
  const w = werte;

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const { title, event_type, is_recurring, start_time, end_time, location, lecturer, is_hidden, module_id, intervall_wochen, gueltig_ab, gueltig_bis } = w;
    const json: EventInput = {
      title, event_type, is_recurring, start_time, end_time, location, lecturer, is_hidden, module_id, intervall_wochen, gueltig_ab, gueltig_bis,
      day_of_week: is_recurring ? w.day_of_week : null,
      event_date: is_recurring ? null : w.event_date,
      semester: is_recurring ? w.semester : null, // folgt sonst aus dem Datum
    };
    speichern.mutate({ id: event?.id ?? null, trotzdem: ueberschneidung !== null, json }, { onSuccess: onClose });
  };

  const feld = (name: "start_time" | "end_time" | "event_date" | "gueltig_ab" | "gueltig_bis", label: string, required = false) => (
    <div className="space-y-1.5">
      <Label htmlFor={`event-${name}`}>{label}</Label>
      <Input
        id={`event-${name}`}
        type={name.endsWith("time") ? "time" : "date"}
        required={required}
        value={w[name] ?? ""}
        onChange={(e) => setze({ [name]: e.target.value || null })}
      />
    </div>
  );
  const text = (name: "location" | "lecturer", label: string) => (
    <div className="space-y-1.5">
      <Label htmlFor={`event-${name}`}>{label}</Label>
      <Input id={`event-${name}`} maxLength={200} value={w[name] ?? ""} onChange={(e) => setze({ [name]: e.target.value || null })} />
    </div>
  );

  return (
    <Dialog
      title={event ? t("editTitle") : t("newTitle")}
      onClose={onClose}
      footer={
        <>
          {event && (
            <Button type="button" variant="ghost" className="mr-auto text-destructive" disabled={busy} onClick={() => loeschen.mutate(event.id, { onSuccess: onClose })}>
              {t("deleteBtn")}
            </Button>
          )}
          <Button type="button" variant="outline" onClick={onClose} disabled={busy}>{t("cancelBtn")}</Button>
          <Button type="submit" form="event-form" disabled={busy}>
            {speichern.isPending ? t("savingBtn") : ueberschneidung ? t("forceSaveBtn") : t("saveBtn")}
          </Button>
        </>
      }
    >
      <form id="event-form" onSubmit={handleSubmit} className="space-y-4">
        <div className="space-y-1.5">
          <Label htmlFor="event-module">{t("moduleLabel")}</Label>
          <ModuleSelect
            id="event-module"
            value={w.module_id}
            // Der Modulname ist meist auch der Titel, Eigenes bleibt stehen
            onChange={(module_id, name) => setze({ module_id, ...(w.title === "" && name && { title: name }) })}
          />
        </div>
        <div className="grid gap-4 sm:grid-cols-2">
          <div className="space-y-1.5">
            <Label htmlFor="event-title">{t("titleLabel")}</Label>
            <Input id="event-title" required maxLength={200} value={w.title} onChange={(e) => setze({ title: e.target.value })} />
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="event-type">{t("typeLabel")}</Label>
            <Select
              id="event-type"
              value={w.event_type}
              onChange={(e) => {
                const event_type = e.target.value as EventType;
                setze({ event_type, ...(event_type === "EXAM" && { is_recurring: false }) });
              }}
            >
              {EVENT_TYPES.map((typ) => <option key={typ} value={typ}>{t(`types.${typ}`)}</option>)}
            </Select>
          </div>
        </div>

        <label className="flex cursor-pointer items-center gap-2 text-sm font-medium">
          <input type="checkbox" checked={w.is_recurring} disabled={w.event_type === "EXAM"} onChange={(e) => setze({ is_recurring: e.target.checked })} />
          {t("recurringLabel")}
        </label>

        {w.is_recurring ? (
          <div className="grid gap-4 sm:grid-cols-2">
            <div className="space-y-1.5">
              <Label htmlFor="event-day">{t("dayLabel")}</Label>
              <Select id="event-day" value={w.day_of_week ?? 0} onChange={(e) => setze({ day_of_week: Number(e.target.value) })}>
                {(t.raw("days") as string[]).map((name, i) => <option key={name} value={i}>{name}</option>)}
              </Select>
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="event-interval">{t("intervalLabel")}</Label>
              <Select
                id="event-interval"
                value={w.intervall_wochen}
                onChange={(e) => setze({ intervall_wochen: Number(e.target.value), ...(e.target.value !== "1" && !w.gueltig_ab && { gueltig_ab: tag }) })}
              >
                {[1, 2, 3, 4].map((n) => <option key={n} value={n}>{t("interval", { n })}</option>)}
              </Select>
            </div>
            <div className="space-y-1.5 sm:col-span-2">
              <Label htmlFor="event-semester">{t("semesterLabel")}</Label>
              <Select id="event-semester" value={w.semester ?? semester} onChange={(e) => setze({ semester: e.target.value })}>
                {[-1, 0, 1, 2].map((n) => semesterPlus(semester, n)).map((code) => <option key={code} value={code}>{semesterLabel(code, locale)}</option>)}
              </Select>
              <p className="text-xs text-muted-foreground">{t("semesterHint")}</p>
            </div>
            {feld("gueltig_ab", t("validFrom"), w.intervall_wochen > 1)}
            {feld("gueltig_bis", t("validUntil"))}
          </div>
        ) : (
          feld("event_date", t("dateLabel"), true)
        )}

        <div className="grid grid-cols-2 gap-4">
          {feld("start_time", t("fromLabel"), !!w.end_time)}
          {feld("end_time", t("toLabel"))}
          {text("location", t("locationLabel"))}
          {text("lecturer", t("lecturerLabel"))}
        </div>

        <label className="flex cursor-pointer items-center gap-2 text-sm text-muted-foreground">
          <input type="checkbox" checked={w.is_hidden} onChange={(e) => setze({ is_hidden: e.target.checked })} />
          {t("hiddenLabel")}
        </label>

        {ueberschneidung && <Hinweis art="warnung">{t("collision", { title: ueberschneidung })}</Hinweis>}
        {fehler && <Hinweis art="fehler">{fehler.message || t("saveError")}</Hinweis>}
      </form>
    </Dialog>
  );
}
