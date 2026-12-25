import { getTranslations } from "next-intl/server";
import { StudyPlanBoard } from "@/components/study/StudyPlanBoard";
import { Seitenkopf } from "@/components/ui/feedback";

export default async function Page() {
  const t = await getTranslations("dashboard.studyPlan");
  return (
    <>
      <Seitenkopf title={t("title")} description={t("description")} />
      <StudyPlanBoard />
    </>
  );
}
