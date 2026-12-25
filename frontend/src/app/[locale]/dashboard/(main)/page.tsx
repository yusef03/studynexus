import { getTranslations } from "next-intl/server";
import { ExamCountdownWidget } from "@/components/dashboard/ExamCountdownWidget";
import { MilestoneWidget } from "@/components/dashboard/MilestoneWidget";
import { OpenTasks } from "@/components/dashboard/OpenTasks";
import { UpcomingWidget } from "@/components/dashboard/UpcomingWidget";
import { FeeReminder } from "@/components/fees/FeeReminder";
import { StatsCard } from "@/components/study/StatsCard";
import { Seitenkopf } from "@/components/ui/feedback";
import { backendGet, sitzungstoken } from "@/lib/backend";
import { heute } from "@/lib/heute";
import type { User } from "@/types/user";

export default async function OverviewPage({ params }: { params: Promise<{ locale: string }> }) {
  const { locale } = await params;
  const { daten: user } = await backendGet<User>("me", await sitzungstoken(locale));
  const t = await getTranslations("dashboard.overview");
  const vorname = user?.full_name?.split(" ")[0];
  const tag = await heute();

  return (
    <>
      <Seitenkopf title={vorname ? t("welcome", { name: vorname }) : t("welcomeFallback")} description={t("subtitle")} />
      <FeeReminder heute={tag} />
      <StatsCard />
      <div className="grid gap-6 lg:grid-cols-3">
        <div className="space-y-6 lg:col-span-2">
          <ExamCountdownWidget heute={tag} />
          <UpcomingWidget heute={tag} />
        </div>
        <div className="space-y-6">
          <OpenTasks heute={tag} />
          <MilestoneWidget />
        </div>
      </div>
    </>
  );
}
