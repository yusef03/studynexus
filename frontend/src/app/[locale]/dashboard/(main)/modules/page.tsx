import { getTranslations } from "next-intl/server";
import { ImportButton } from "@/components/import/ImportButton";
import { ModuleList } from "@/components/study/ModuleList";
import { Seitenkopf } from "@/components/ui/feedback";

export default async function Page() {
  const t = await getTranslations("dashboard.modules");
  return (
    <>
      <Seitenkopf title={t("title")} description={t("description")}><ImportButton /></Seitenkopf>
      <ModuleList />
    </>
  );
}
