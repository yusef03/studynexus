import { getTranslations } from "next-intl/server";
import { ScheduleBoard } from "@/components/schedule/ScheduleBoard";
import { Seitenkopf } from "@/components/ui/feedback";
import { heute } from "@/lib/heute";

export default async function Page() {
  const t = await getTranslations("dashboard.schedule");
  return (
    <>
      <Seitenkopf title={t("title")} description={t("description")} />
      <ScheduleBoard heute={await heute()} />
    </>
  );
}
