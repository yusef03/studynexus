import { getTranslations } from "next-intl/server";
import { ImportButton } from "@/components/import/ImportButton";
import { FeesOverview } from "@/components/fees/FeesOverview";
import { Seitenkopf } from "@/components/ui/feedback";

export default async function Page() {
  const t = await getTranslations("dashboard.fees");
  return (
    <>
      <Seitenkopf title={t("title")} description={t("description")}><ImportButton /></Seitenkopf>
      <FeesOverview />
    </>
  );
}
