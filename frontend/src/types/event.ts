export const EVENT_TYPES = [
  "LECTURE", "EXERCISE", "TUTORIAL", "SEMINAR", "PRACTICUM", "EXAM", "CUSTOM_STUDY", "FOCUS", "WORK", "LIFE",
] as const;
export type EventType = (typeof EVENT_TYPES)[number];

/** Datum als YYYY-MM-DD, Uhrzeit als HH:MM(:SS), Wochentag 0 = Montag */
export interface EventInput {
  title: string;
  event_type: EventType;
  semester: string | null;
  is_recurring: boolean;
  day_of_week: number | null;
  event_date: string | null;
  intervall_wochen: number;
  gueltig_ab: string | null;
  gueltig_bis: string | null;
  start_time: string | null;
  end_time: string | null;
  location: string | null;
  lecturer: string | null;
  is_hidden: boolean;
  module_id: string | null;
}

export interface Event extends EventInput {
  id: string;
  semester: string;
}
