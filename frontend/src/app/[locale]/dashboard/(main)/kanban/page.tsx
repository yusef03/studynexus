import { getTranslations } from "next-intl/server";
import { KanbanBoard } from "@/components/kanban/KanbanBoard";
import { Seitenkopf } from "@/components/ui/feedback";

export default async function Page() {
  const t = await getTranslations("dashboard.kanban");
  return (
    <>
      <Seitenkopf title={t("title")} description={t("description")} />
      <KanbanBoard />
    </>
  );
}
