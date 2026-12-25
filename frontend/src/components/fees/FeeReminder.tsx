"use client";

import Link from "next/link";
import { useLocale, useTranslations } from "next-intl";
import { Hinweis } from "@/components/ui/feedback";
import { useBeitraege } from "@/hooks/queries/study";
import { formatTag, plusTage } from "@/lib/datum";
import { semesterLabel } from "@/lib/semesterUtils";

/** So lange nach Fristende wird noch erinnert, später hilft nur noch die Hochschule. */
const NACHLAUF = 30;

/** Erinnert während der Rückmeldung, solange nicht bezahlt ist. */
export function FeeReminder({ heute }: { heute: string }) {
  const t = useTranslations("dashboard.fees");
  const locale = useLocale();
  const { data } = useBeitraege();
  const faellig = data?.semester.find(
    (b) => !b.bezahlt && b.rueckmeldung_von && b.rueckmeldung_bis && b.rueckmeldung_von <= heute && heute <= plusTage(b.rueckmeldung_bis, NACHLAUF),
  );
  if (!faellig) return null;
  const zuSpaet = heute > faellig.rueckmeldung_bis!;
  return (
    <Hinweis art={zuSpaet ? "fehler" : "warnung"}>
      {t(zuSpaet ? "reminderLate" : "reminder", { sem: semesterLabel(faellig.semester, locale), date: formatTag(faellig.rueckmeldung_bis!, locale) })}{" "}
      <Link href={`/${locale}/dashboard/fees`} className="font-medium underline">{t("title")}</Link>
    </Hinweis>
  );
}
